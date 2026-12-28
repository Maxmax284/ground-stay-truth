// get-availability
// -----------------------------------------------------------------------------
// Public endpoint feeding the /stay page + booking form + embed widget.
// Anonymous. Returns unit inventory + which dates are held.
//
// "Held" = any booking in `BLOCKING_STATES` OR a maintenance block that
// overlaps the requested window. Same list the DB overlap trigger uses —
// keep them in sync or the calendar lies to guests.
//
// Selects `listing_category` and `region` so the Stay page can tab between
// On-site / Premium Villa / Luxury Villa / Long Stay.
// -----------------------------------------------------------------------------
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  addDaysIso,
  bookableBlockedRanges,
  isOutOfService,
  mergeRanges,
  type DateRange,
} from "../_shared/groupAvailability.ts";

const BLOCKING_STATES = ["inquiry", "soft_hold", "pending_approval", "pending_deposit", "confirmed", "checked_in"];

/** Today's date at the camp (Asia/Bangkok), as YYYY-MM-DD. */
function campToday(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Everything that keeps a room from being booked, per room: the booking's own
 * dates, its room-by-room segments (a guest moved mid-stay occupies the room
 * they moved INTO), and maintenance. Same three checks the database runs on
 * write, so the calendar and the booking engine agree.
 */
async function loadRoomRanges(supabase: any, unitIds: string[], today: string) {
  const [bookings, segments, maintenance] = await Promise.all([
    supabase
      .from("bookings")
      .select("unit_id, check_in, check_out")
      .in("unit_id", unitIds)
      .in("state", BLOCKING_STATES)
      .gte("check_out", today),
    supabase
      .from("booking_segments")
      .select("unit_id, starts_on, ends_on, bookings!inner(state)")
      .in("unit_id", unitIds)
      .in("status", ["active", "pending"])
      .in("bookings.state", BLOCKING_STATES)
      .gte("ends_on", today),
    supabase
      .from("maintenance_blocks")
      .select("unit_id, start_date, end_date")
      .in("unit_id", unitIds)
      .gte("end_date", today),
  ]);
  if (bookings.error) throw bookings.error;
  if (segments.error) throw segments.error;
  if (maintenance.error) throw maintenance.error;

  const occupied = new Map<string, DateRange[]>();
  const closed = new Map<string, DateRange[]>();
  for (const id of unitIds) { occupied.set(id, []); closed.set(id, []); }
  for (const b of bookings.data ?? []) occupied.get(b.unit_id)?.push({ start: b.check_in, end: b.check_out });
  for (const sg of segments.data ?? []) occupied.get(sg.unit_id)?.push({ start: sg.starts_on, end: sg.ends_on });
  for (const m of maintenance.data ?? []) closed.get(m.unit_id)?.push({ start: m.start_date, end: m.end_date });

  return {
    /** Merged blocked ranges for one room (bookings + segments + maintenance). */
    blockedFor: (id: string) => mergeRanges([...(occupied.get(id) ?? []), ...(closed.get(id) ?? [])]),
    /** True when the room is closed for maintenance for most of the next month. */
    outOfService: (id: string) => isOutOfService(closed.get(id) ?? [], today),
  };
}

const ALLOWED_ORIGINS = [
  Deno.env.get("SITE_URL") || "https://ground-stay-truth.lovable.app",
  "https://ground-stay-truth.lovable.app",
  "http://localhost:5173",
  "http://localhost:8080",
];

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Allow Lovable preview/dev origins
  if (/^https:\/\/[a-z0-9-]+\.lovableproject\.com$/.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.lovable\.app$/.test(origin)) return true;
  if (/^https:\/\/id-preview--[a-z0-9-]+\.lovable\.app$/.test(origin)) return true;
  return false;
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  // For a public embed widget, reflecting the origin is safe (no cookies/credentials)
  // and prevents CDN/proxy caching from serving the wrong Allow-Origin to another site.
  const allowedOrigin = origin && (isAllowedOrigin(origin) || origin.startsWith("https://")) ? origin : "*";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Cache-Control": "public, max-age=30, s-maxage=60",
  };
}

// ── Simple in-memory rate limiter (per IP) ──
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 120; // max calls per window — generous for shared NAT / corporate / mobile carriers
const RATE_WINDOW_MS = 60 * 1000; // 1 minute

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT) return false;
  entry.count++;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: getCorsHeaders(req) });
  }

  // Rate limit by IP (or fallback to generic key)
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(clientIp)) {
    // Return 200 with fallback signal so the embed degrades gracefully instead of showing a red error
    return new Response(JSON.stringify({ error: "RATE_LIMITED", fallback: true, message: "Please try again in a moment" }), {
      status: 200,
      headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    });
  }

  try {
    const url = new URL(req.url);
    const unitId = url.searchParams.get("unit_id");
    const groupId = url.searchParams.get("group_id");
    const mode = url.searchParams.get("mode"); // "groups" returns room types

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Fetch currency symbol from policy_settings
    const { data: currencyRow } = await supabase
      .from("policy_settings")
      .select("value")
      .eq("key", "currency_symbol")
      .maybeSingle();
    const currencySymbol = currencyRow?.value ? String(currencyRow.value).replace(/^"|"$/g, "") : "฿";

    // Never expose practice/sandbox properties, rooms, or room types publicly.
    const { data: liveProps, error: lpErr } = await supabase
      .from("properties")
      .select("id, name, slug, operational_mode")
      .eq("is_active", true)
      .eq("is_sandbox", false)
      .order("name");
    if (lpErr) throw lpErr;
    const livePropertyIds = (liveProps ?? []).map((p: any) => p.id);

    // MODE: Return room types (unit groups) with representative info
    if (mode === "groups") {
      const { data: groups, error: gErr } = await supabase
        .from("unit_groups")
        .select("id, name, description, sort_order")
        .eq("is_active", true)
        .order("sort_order");
      if (gErr) throw gErr;

      const { data: units, error: uErr } = livePropertyIds.length
        ? await supabase
            .from("units")
            .select("id, group_id, base_price, capacity, min_nights, amenities, photos, cleaning_fee, weekend_price, description")
            .eq("is_active", true)
            .in("property_id", livePropertyIds)
            .order("sort_order")
        : { data: [], error: null };
      if (uErr) throw uErr;

      const today = campToday();
      const rooms = await loadRoomRanges(supabase, (units ?? []).map((u: any) => u.id), today);

      const roomTypes = (groups ?? [])
        .filter((g: any) => (units ?? []).some((u: any) => u.group_id === g.id))
        .map((g: any) => {
          const allGroupUnits = (units ?? []).filter((u: any) => u.group_id === g.id);
        // Count only rooms guests can actually be given (not under renovation).
        const groupUnits = allGroupUnits.filter((u: any) => !rooms.outOfService(u.id));
        const rep = groupUnits[0] ?? allGroupUnits[0];
        return {
          id: g.id,
          name: g.name,
          description: rep?.description || g.description,
          unitCount: groupUnits.length,
          base_price: rep?.base_price ?? 0,
          weekend_price: rep?.weekend_price ?? null,
          capacity: rep?.capacity ?? 2,
          min_nights: rep?.min_nights ?? 1,
          amenities: rep?.amenities ?? [],
          photos: rep?.photos ?? [],
          cleaning_fee: rep?.cleaning_fee ?? 0,
        };
      });

      return new Response(JSON.stringify({ roomTypes, currencySymbol }), {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // MODE: Single unit by ID (existing behavior)
    if (unitId) {
      const { data: unit, error: unitError } = livePropertyIds.length
        ? await supabase
            .from("units")
            .select("id, name, description, capacity, base_price, weekend_price, cleaning_fee, min_nights, amenities, photos")
            .eq("id", unitId)
            .eq("is_active", true)
            .in("property_id", livePropertyIds)
            .maybeSingle()
        : { data: null, error: null };

      if (unitError) throw unitError;
      if (!unit) {
        return new Response(JSON.stringify({ error: "Unit not found" }), {
          status: 404,
          headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
        });
      }

      const today = campToday();
      const rooms = await loadRoomRanges(supabase, [unitId], today);
      const roomRanges = [rooms.blockedFor(unitId)];
      const blockedRanges = bookableBlockedRanges(roomRanges, today, addDaysIso(today, 366), unit.min_nights ?? 1);

      return new Response(JSON.stringify({ unit, blockedRanges, roomRanges, currencySymbol }), {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // MODE: Group availability - blocked dates across all units in group
    if (groupId) {
      const { data: groupUnits, error: guErr } = livePropertyIds.length
        ? await supabase
            .from("units")
            .select("id, name, description, capacity, base_price, weekend_price, cleaning_fee, min_nights, amenities, photos")
            .eq("group_id", groupId)
            .eq("is_active", true)
            .in("property_id", livePropertyIds)
            .order("sort_order")
        : { data: [], error: null };
      if (guErr) throw guErr;

      const rep = groupUnits?.[0];
      if (!rep) {
        return new Response(JSON.stringify({ error: "Room type not found" }), {
          status: 404,
          headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
        });
      }

      // Get the group name
      const { data: group } = await supabase
        .from("unit_groups")
        .select("name")
        .eq("id", groupId)
        .single();

      const unitIds = (groupUnits ?? []).map((u: any) => u.id);

      const today = campToday();
      const rooms = await loadRoomRanges(supabase, unitIds, today);

      // One anonymous list of blocked dates per room (no ids, no names) so the
      // page can tell a guest how long they can stay WITHOUT changing rooms.
      const roomRanges = unitIds.map((uid: string) => rooms.blockedFor(uid));

      // A night shows as open only when a single room is free that night as
      // part of a gap long enough for the minimum stay.
      const groupBlocked = bookableBlockedRanges(roomRanges, today, addDaysIso(today, 366), rep.min_nights ?? 1);
      const inServiceCount = unitIds.filter((uid: string) => !rooms.outOfService(uid)).length;

      const unit = {
        ...rep,
        name: group?.name ?? rep.name,
      };

      return new Response(JSON.stringify({ unit, blockedRanges: groupBlocked, roomRanges, currencySymbol, unitCount: inServiceCount, totalCount: unitIds.length }), {
        headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // All active units with property + group info (group_id lets the client
    // collapse sibling rooms into a single "X available" card to prevent the
    // appearance of duplicate listings).
    const { data: units, error } = livePropertyIds.length
      ? await supabase
          .from("units")
          .select("id, name, description, capacity, base_price, weekend_price, cleaning_fee, min_nights, amenities, photos, property_id, group_id, sort_order, listing_category, region")
          .eq("is_active", true)
          .in("property_id", livePropertyIds)
          .order("sort_order", { ascending: true, nullsFirst: false })
          .order("base_price", { ascending: true })
      : { data: [], error: null };

    if (error) throw error;

    const properties = liveProps ?? [];

    // Fetch active groups so the client can show group display name + count
    const { data: allGroups } = await supabase
      .from("unit_groups")
      .select("id, name, sort_order")
      .eq("is_active", true)
      .order("sort_order");
    const liveGroupIds = new Set((units ?? []).map((u: any) => u.group_id).filter(Boolean));
    const groups = (allGroups ?? []).filter((g: any) => liveGroupIds.has(g.id));

    // Flag rooms closed for renovation so the page doesn't count them as
    // rooms a guest could be given.
    const allIds = (units ?? []).map((u: any) => u.id);
    const today = campToday();
    const { data: closures, error: cErr } = allIds.length
      ? await supabase
          .from("maintenance_blocks")
          .select("unit_id, start_date, end_date")
          .in("unit_id", allIds)
          .gte("end_date", today)
      : { data: [], error: null };
    if (cErr) throw cErr;
    const unitsOut = (units ?? []).map((u: any) => ({
      ...u,
      in_service: !isOutOfService(
        (closures ?? []).filter((m: any) => m.unit_id === u.id).map((m: any) => ({ start: m.start_date, end: m.end_date })),
        today,
      ),
    }));

    return new Response(JSON.stringify({ units: unitsOut, properties: properties ?? [], groups: groups ?? [], currencySymbol }), {
      headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error(JSON.stringify({
      level: "ERROR",
      function: "get-availability",
      error: err?.message || "Unknown error",
      stack: err?.stack,
      timestamp: new Date().toISOString(),
    }));
    // Return 200 + fallback signal so the embed never crashes external pages with a hard error.
    return new Response(JSON.stringify({ error: "SERVICE_UNAVAILABLE", fallback: true, message: "Availability temporarily unavailable" }), {
      status: 200,
      headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
