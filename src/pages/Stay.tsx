import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "@/lib/router-compat";
import { format, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isToday, isBefore, startOfDay } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Home, Users, Moon, Sparkles, ChevronLeft, ChevronRight, CalendarDays, ArrowRight, MapPin, Clock, Shield, ListChecks, Building2, Plus, Minus } from "lucide-react";
import { formatPriceSimple } from "@/lib/currency";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import { CarouselDots } from "@/components/CarouselDots";
import { TestimonialSection } from "@/components/TestimonialSection";
import { AmenityList } from "@/components/AmenityBadge";
import { PWAInstallBanner } from "@/components/PWAInstallBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { FetchErrorState } from "@/components/FetchErrorState";
import { logClientError } from "@/lib/errorLogging";
import { getStayCacheVersion, subscribeToStayCacheBust } from "@/lib/stayCacheBust";
import lamaiLogo from "@/assets/lamai-logo.png";
import Seo from "@/components/Seo";
import { longestStayFrom, type DateRange } from "../../supabase/functions/_shared/groupAvailability";


const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

interface UnitData {
  id: string;
  name: string;
  description: string | null;
  capacity: number;
  base_price: number;
  weekend_price: number | null;
  cleaning_fee: number | null;
  min_nights: number;
  amenities: string[] | null;
  photos: string[] | null;
  property_id: string | null;
  group_id: string | null;
  listing_category?: string | null;
  region?: string | null;
  /** False when the room is closed for maintenance for most of the next month. */
  in_service?: boolean;
}

type CategoryKey = "all" | "on_site" | "premium_villa" | "luxury_villa" | "long_stay";
const CATEGORY_TABS: { key: CategoryKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "on_site", label: "On-site" },
  { key: "premium_villa", label: "Premium Villa" },
  { key: "luxury_villa", label: "Luxury Villa" },
  { key: "long_stay", label: "Long Stay" },
];

interface PropertyData {
  id: string;
  name: string;
  slug: string;
  operational_mode: string;
}

interface GroupData {
  id: string;
  name: string;
  sort_order: number | null;
}

type BlockedRange = DateRange;

/** What the calendar needs for one card: nights to cross out, plus each
 *  room's own blocked dates so we can say how long one room stays free. */
interface CardAvailability { blocked: BlockedRange[]; rooms: BlockedRange[][] | null; }

export default function Stay() {
  const navigate = useNavigate();
  const [units, setUnits] = useState<UnitData[]>([]);
  const [properties, setProperties] = useState<PropertyData[]>([]);
  const [groups, setGroups] = useState<GroupData[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [currencySymbol, setCurrencySymbol] = useState("฿");
  const [blockedByUnit, setBlockedByUnit] = useState<Record<string, CardAvailability>>({});
  const [availabilityFailed, setAvailabilityFailed] = useState<Record<string, boolean>>({});
  const [expandedUnit, setExpandedUnit] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryKey>("all");
  const [cacheV, setCacheV] = useState<string>(() => getStayCacheVersion());

  // Listen for staff-triggered cache busts (pricing/policy edits) in any tab.
  // When we hear one, wipe per-unit calendar caches and re-run the fetch effect.
  useEffect(() => {
    return subscribeToStayCacheBust((v) => {
      setCacheV(v);
      setBlockedByUnit({});
    });
  }, []);

  // Fetch camp_info for summary
  const [campSummary, setCampSummary] = useState<any>(null);

  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch(`${SUPABASE_URL}/functions/v1/get-availability?v=${cacheV}`, {
          headers: { apikey: SUPABASE_KEY },
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        const fetchedUnits = data.units ?? [];
        const fetchedProperties = data.properties ?? [];
        const fetchedGroups = data.groups ?? [];
        const fetchedSymbol = data.currencySymbol ?? "฿";
        setUnits(fetchedUnits);
        setProperties(fetchedProperties);
        setGroups(fetchedGroups);
        setCurrencySymbol(fetchedSymbol);
        setFetchError(false);
        // Cache for offline use
        try {
          localStorage.setItem("gs_cache_units", JSON.stringify(fetchedUnits));
          localStorage.setItem("gs_cache_props", JSON.stringify(fetchedProperties));
          localStorage.setItem("gs_cache_groups", JSON.stringify(fetchedGroups));
          localStorage.setItem("gs_cache_currency", fetchedSymbol);
        } catch { /* quota */ }
      } catch (err: any) {
        // Log the failure for observability
        logClientError({
          action: "fetch:get-availability",
          category: "edge_function_error",
          failureReason: err?.message || "Unknown fetch error",
        });
        // Offline or error — load from cache
        try {
          const cached = localStorage.getItem("gs_cache_units");
          const cachedProps = localStorage.getItem("gs_cache_props");
          const cachedGroups = localStorage.getItem("gs_cache_groups");
          const cachedCurrency = localStorage.getItem("gs_cache_currency");
          if (cached) {
            setUnits(JSON.parse(cached));
            if (cachedProps) setProperties(JSON.parse(cachedProps));
            if (cachedGroups) setGroups(JSON.parse(cachedGroups));
            if (cachedCurrency) setCurrencySymbol(cachedCurrency);
          } else {
            setFetchError(true);
          }
        } catch {
          setFetchError(true);
        }
      }
      setLoading(false);
    })();
  }, [cacheV]);

  // Fetch camp info from policy_settings (public read)
  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/policy_settings?key=eq.camp_info&select=value`, {
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        });
        const data = await resp.json();
        if (data?.[0]?.value) {
          setCampSummary(data[0].value);
          try { localStorage.setItem("gs_cache_camp", JSON.stringify(data[0].value)); } catch { /* quota */ }
        }
      } catch {
        try {
          const cached = localStorage.getItem("gs_cache_camp");
          if (cached) setCampSummary(JSON.parse(cached));
        } catch { /* silent */ }
      }
    })();
  }, []);

  const handleRequestBooking = (unitId: string) => {
    navigate(`/auth/guest?unit=${unitId}`);
  };

  const staffLoginHref = `/auth${window.location.search}`;

  const toggleAvailability = async (unitId: string, groupId?: string | null) => {
    if (expandedUnit === unitId) {
      setExpandedUnit(null);
      return;
    }
    setExpandedUnit(unitId);
    if (!blockedByUnit[unitId]) {
      setAvailabilityFailed((prev) => ({ ...prev, [unitId]: false }));
      try {
        // When the card represents a group of sibling units, ask for the
        // whole room type: a night is open only when one single room is free
        // for a bookable stretch. Otherwise use the single unit's calendar.
        const query = groupId ? `?group_id=${groupId}&v=${cacheV}` : `?unit_id=${unitId}&v=${cacheV}`;
        const resp = await fetch(`${SUPABASE_URL}/functions/v1/get-availability${query}`, {
          headers: { apikey: SUPABASE_KEY },
        });
        const data = await resp.json();
        if (!Array.isArray(data?.blockedRanges)) throw new Error("no availability");
        setBlockedByUnit((prev) => ({
          ...prev,
          [unitId]: { blocked: data.blockedRanges, rooms: Array.isArray(data.roomRanges) ? data.roomRanges : null },
        }));
      } catch {
        // Never paint an all-open calendar we could not load.
        setAvailabilityFailed((prev) => ({ ...prev, [unitId]: true }));
      }
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <OfflineBanner />
      <Seo
        path="/stay"
        title="Camp Rooms & Villas — LMT CampStay Koh Samui"
        description="Browse Lamai Muay Thai camp accommodation on Koh Samui: on-site rooms, premium and luxury villas, and long-stay options with nightly rates."
        jsonLd={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "LMT CampStay accommodation",
          itemListElement: units.slice(0, 25).map((u, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Accommodation",
              name: u.name,
              description: u.description ?? undefined,
              image: u.photos?.[0] ?? undefined,
              occupancy: { "@type": "QuantitativeValue", maxValue: u.capacity },
              amenityFeature: (u.amenities ?? []).map((a) => ({
                "@type": "LocationFeatureSpecification",
                name: a,
              })),
              offers: {
                "@type": "Offer",
                price: u.base_price,
                priceCurrency: "THB",
                availability: "https://schema.org/InStock",
              },
            },
          })),
        }}
      />


      
      {/* Hero */}
      <header className="relative auth-hero-bg text-primary-foreground overflow-hidden">
        <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
          <LanguageSelector />
        </div>
        <div className="relative z-10 max-w-5xl mx-auto px-4 py-16 sm:py-24 text-center space-y-4">
          <h1 className="font-stat text-5xl sm:text-6xl font-bold tracking-tight uppercase">
            LMT CampStay
          </h1>
          <p className="font-stat text-sm tracking-[0.2em] uppercase text-primary-foreground/60">
            Accommodation · Koh Samui
          </p>
          <p className="font-stat text-xs tracking-[0.2em] uppercase text-primary-foreground/50 flex items-center justify-center gap-1.5">
            <span>Powered by</span>
            <img src={lamaiLogo} alt="" className="h-4 w-4 opacity-60" loading="lazy" width={512} height={512} />
            <a href="https://lamaimuaythai.com" target="_blank" rel="noopener noreferrer" className="hover:text-primary-foreground/80 transition-colors">
              Lamai Muay Thai
            </a>
          </p>
          <p className="text-lg text-primary-foreground/80 max-w-xl mx-auto">
            Purpose-built accommodation for fighters, travelers, and long-term guests across our Koh Samui properties.
          </p>

          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <div className="flex items-center gap-2 text-sm text-primary-foreground/70">
              <Shield className="h-4 w-4" /> Direct booking — no commissions
            </div>
            <div className="flex items-center gap-2 text-sm text-primary-foreground/70">
              <Building2 className="h-4 w-4" /> {properties.length || 2} properties
            </div>
            <div className="flex items-center gap-2 text-sm text-primary-foreground/70">
              <Clock className="h-4 w-4" /> Long-stay discounts available
            </div>
          </div>
        </div>
        <div className="thai-stripe" />
      </header>

      {/* Units Grid — grouped by property */}
      <main className="max-w-5xl mx-auto px-4 py-10 space-y-10">
        {loading ? (
          <section>
            <Skeleton className="h-8 w-48 mb-6" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-80 w-full rounded-xl" />)}
            </div>
          </section>
        ) : fetchError ? (
          <FetchErrorState message="Unable to load rooms" />
        ) : units.length === 0 ? (
          <p className="text-muted-foreground text-center py-16">No rooms available at this time. Please check back later.</p>
        ) : (
          <>
            {/* Category tabs */}
            <div className="flex flex-wrap gap-2 justify-center border-b pb-4">
              {CATEGORY_TABS.map((tab) => {
                const count = tab.key === "all"
                  ? units.length
                  : units.filter((u) => (u.listing_category ?? "on_site") === tab.key).length;
                const active = category === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCategory(tab.key)}
                    className={`font-stat uppercase tracking-tight text-xs sm:text-sm px-4 py-2 rounded-full border transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:text-foreground hover:border-foreground/40"
                    }`}
                  >
                    {tab.label} <span className="opacity-60">({count})</span>
                  </button>
                );
              })}
            </div>

            {/* Group units by property */}
            {(() => {
              const PROPERTY_META: Record<string, { tagline: string; icon: typeof Home }> = {
                "lamai-muay-thai": { tagline: "Fighter's quarters — steps from the gym", icon: Home },
                "koh-shanti-guesthouse": { tagline: "Peaceful long-stay living on Koh Samui", icon: Building2 },
              };

              const visibleUnits = category === "all"
                ? units
                : units.filter((u) => (u.listing_category ?? "on_site") === category);

              if (visibleUnits.length === 0) {
                return (
                  <p className="text-muted-foreground text-center py-16">
                    No listings in this category yet. Check back soon.
                  </p>
                );
              }

              // Build sections: known properties first, then any unassigned units
              const grouped = new Map<string | null, UnitData[]>();
              for (const u of visibleUnits) {
                const key = u.property_id;
                if (!grouped.has(key)) grouped.set(key, []);
                grouped.get(key)!.push(u);
              }


              // Order: properties in order, then null
              const orderedKeys: (string | null)[] = [
                ...properties.map((p) => p.id).filter((id) => grouped.has(id)),
                ...(grouped.has(null) ? [null] : []),
              ];

              return orderedKeys.map((propId) => {
                const sectionUnits = grouped.get(propId) ?? [];
                const prop = properties.find((p) => p.id === propId);
                const meta = prop ? PROPERTY_META[prop.slug] : undefined;

                return (
                  <section key={propId ?? "unassigned"} className="space-y-6">
                    <div className="space-y-1">
                      <h2 className="font-stat text-2xl font-bold uppercase tracking-tight text-foreground flex items-center gap-2">
                        {meta?.icon ? <meta.icon className="h-5 w-5 text-primary" /> : <Home className="h-5 w-5 text-primary" />}
                        {prop?.name ?? "Available Rooms"}
                      </h2>
                      {meta?.tagline && (
                        <p className="text-sm text-muted-foreground">{meta.tagline}</p>
                      )}
                      {prop?.operational_mode === "long_stay" && (
                        <Badge variant="secondary" className="text-xs">Long-Stay Friendly</Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {(() => {
                        // Collapse sibling units (same group_id) into a single card so guests
                        // don't see "Superior Twin 8 / 9 / 10" as three near-identical listings.
                        // Ungrouped units keep their individual cards.
                        const seenGroups = new Set<string>();
                        const cards: { unit: UnitData; displayName: string; count: number; closed: number; groupId: string | null }[] = [];
                        for (const unit of sectionUnits) {
                          if (unit.group_id) {
                            if (seenGroups.has(unit.group_id)) continue;
                            seenGroups.add(unit.group_id);
                            const siblings = sectionUnits.filter((u) => u.group_id === unit.group_id);
                            const groupName = groups.find((g) => g.id === unit.group_id)?.name ?? unit.name;
                            // Rooms closed for renovation are not rooms we can hand out.
                            const open = siblings.filter((u) => u.in_service !== false);
                            cards.push({
                              unit: open[0] ?? unit,
                              displayName: groupName,
                              count: open.length,
                              closed: siblings.length - open.length,
                              groupId: siblings.length > 1 ? unit.group_id : null,
                            });
                          } else {
                            cards.push({ unit, displayName: unit.name, count: 1, closed: 0, groupId: null });
                          }
                        }
                        return cards.map(({ unit, displayName, count, closed, groupId }) => (
                          <UnitCard
                            key={unit.group_id ?? unit.id}
                            unit={unit}
                            displayName={displayName}
                            availableCount={count}
                            closedCount={closed}
                            groupId={groupId}
                            availabilityFailed={!!availabilityFailed[unit.id]}
                            currencySymbol={currencySymbol}
                            expandedUnit={expandedUnit}
                            blockedByUnit={blockedByUnit}
                            onToggleAvailability={toggleAvailability}
                            onRequestBooking={handleRequestBooking}
                          />
                        ));
                      })()}
                    </div>
                    {propId !== orderedKeys[orderedKeys.length - 1] && <Separator className="mt-4" />}
                  </section>
                );
              });
            })()}
          </>
        )}

        {/* Camp Info Summary */}
        {campSummary && (
          <section className="space-y-4">
            <h2 className="font-stat text-2xl font-bold uppercase tracking-tight text-foreground">About the Camp</h2>
            {(() => {
              // Try to parse structured JSON
              let parsed: Record<string, string> | null = null;
              try {
                const val = typeof campSummary === "object" ? campSummary : JSON.parse(campSummary);
                if (typeof val === "object" && val !== null && !Array.isArray(val)) parsed = val;
              } catch { /* legacy text */ }

              if (parsed) {
                const sections = [
                  { key: "training_schedule", icon: <Clock className="h-4 w-4 text-primary" />, label: "Training Schedule" },
                  { key: "what_to_bring", icon: <ListChecks className="h-4 w-4 text-primary" />, label: "What to Bring" },
                  { key: "gym_rules", icon: <Shield className="h-4 w-4 text-primary" />, label: "Gym Rules" },
                  { key: "airport_directions", icon: <MapPin className="h-4 w-4 text-primary" />, label: "Airport Directions" },
                ];
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {sections.map((s) => {
                      const content = parsed![s.key];
                      if (!content) return null;
                      const firstLine = String(content).split("\n")[0];
                      return (
                        <Card key={s.key}>
                          <CardContent className="pt-5 space-y-1">
                            <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
                              {s.icon} {s.label}
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-2">{firstLine}</p>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                );
              }

              // Legacy plain text fallback
              return (
                <Card>
                  <CardContent className="pt-6">
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{campSummary}</p>
                  </CardContent>
                </Card>
              );
            })()}
            <div className="text-center">
              <Button variant="link" className="p-0 h-auto text-primary" onClick={() => navigate("/auth/guest")}>
                Sign up to learn more <ArrowRight className="h-3 w-3 ml-1" />
              </Button>
            </div>
          </section>
        )}

        {/* Testimonials */}
        <TestimonialSection />

        {/* Footer CTA */}
        <section className="text-center py-8 space-y-4">
          <h2 className="font-stat text-2xl font-bold uppercase tracking-tight text-foreground">Ready to Book?</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            Create a free account to request a booking, upload documents, and manage your stay across any of our properties.
          </p>
          <Button size="lg" onClick={() => navigate("/auth/guest")}>
            <Sparkles className="h-4 w-4 mr-2" />
            Create Your Account
          </Button>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        <p>© {new Date().getFullYear()} <span className="font-stat uppercase tracking-tight">LMT CampStay</span> · Koh Samui</p>
        <a href="/legal" className="text-primary hover:underline">Terms & Privacy</a>
      </footer>

      <PWAInstallBanner variant="guest" />
    </div>
  );
}

/* Mini Calendar for availability preview */
/* Unit Card extracted for use in property sections */

/* Expandable room description — truncates to ~2 lines, reveals full text on click */
function ExpandableDescription({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const ref = useCallback((node: HTMLParagraphElement | null) => {
    if (!node) return;
    // Measure whether the clamped text is actually being cut off
    const check = () => setOverflowing(node.scrollHeight > node.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(node);
    // Store cleanup on the node itself so re-renders don't leak
    (node as any).__ro?.disconnect?.();
    (node as any).__ro = ro;
  }, []);

  return (
    <div className="space-y-1">
      <p
        ref={expanded ? undefined : ref}
        className={`text-sm text-muted-foreground transition-all duration-200 ${expanded ? "" : "line-clamp-2"}`}
      >
        {text}
      </p>
      {(overflowing || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus:outline-none focus-visible:underline"
          aria-expanded={expanded}
        >
          {expanded ? (
            <><Minus className="h-3 w-3" /> Show Less</>
          ) : (
            <><Plus className="h-3 w-3" /> Read More</>
          )}
        </button>
      )}
    </div>
  );
}

function UnitCard({ unit, displayName, availableCount, closedCount = 0, groupId = null, availabilityFailed = false, currencySymbol, expandedUnit, blockedByUnit, onToggleAvailability, onRequestBooking }: {
  unit: UnitData;
  displayName?: string;
  availableCount?: number;
  closedCount?: number;
  groupId?: string | null;
  availabilityFailed?: boolean;
  currencySymbol: string;
  expandedUnit: string | null;
  blockedByUnit: Record<string, CardAvailability>;
  onToggleAvailability: (id: string, groupId?: string | null) => void;
  onRequestBooking: (id: string) => void;
}) {
  const title = displayName ?? unit.name;
  const count = availableCount ?? 1;
  return (
    <Card id={`unit-${unit.id}`} className="overflow-hidden hover-lift scroll-mt-24">
      {unit.photos && unit.photos.length > 0 && (
        <UnitPhotoCarousel photos={unit.photos} name={title} />
      )}
      <CardHeader className="pb-2">
        <CardTitle className="text-xl flex items-center gap-2">
          <Home className="h-5 w-5 text-primary" />
          {title}
        </CardTitle>
        {(count > 1 || closedCount > 0) && (
          <p className="text-xs text-muted-foreground">
            {count > 1
              ? `${count} rooms of this type — we'll assign one automatically`
              : count === 1
                ? "1 room of this type open right now"
                : "Closed for maintenance right now"}
            {closedCount > 0 && count > 0 && ` (${closedCount} closed for maintenance)`}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {unit.description && <ExpandableDescription text={unit.description} />}
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="text-xs"><Users className="h-3 w-3 mr-1" /> Up to {unit.capacity}</Badge>
          <Badge variant="outline" className="text-xs"><Moon className="h-3 w-3 mr-1" /> Min {unit.min_nights} night{unit.min_nights > 1 ? "s" : ""}</Badge>
        </div>
        <AmenityList amenities={unit.amenities} max={6} />
        <Separator />
        <div className="flex items-center justify-between">
          <div>
            <span className="text-lg font-bold text-foreground">{formatPriceSimple(unit.base_price, currencySymbol)}</span>
            <span className="text-sm text-muted-foreground">/night</span>
          </div>
          {Number(unit.weekend_price ?? 0) > 0 && (
            <span className="text-xs text-muted-foreground">Weekend: {formatPriceSimple(unit.weekend_price, currencySymbol)}</span>
          )}
        </div>
        {Number(unit.cleaning_fee ?? 0) > 0 && (
          <p className="text-xs text-muted-foreground">+ {formatPriceSimple(unit.cleaning_fee, currencySymbol)} cleaning fee</p>
        )}
        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="outline" className="flex-1" onClick={() => onToggleAvailability(unit.id, groupId)}>
            <CalendarDays className="h-4 w-4 mr-1" />
            {expandedUnit === unit.id ? "Hide" : "Availability"}
          </Button>
          <Button size="sm" className="flex-1" onClick={() => onRequestBooking(unit.id)}>
            Request Booking <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
        {expandedUnit === unit.id && (
          availabilityFailed ? (
            <p className="mt-2 rounded-lg border p-3 text-xs text-muted-foreground" role="alert">
              Couldn't load availability. Tap Availability again, or send a request and we'll confirm dates.
            </p>
          ) : blockedByUnit[unit.id] ? (
            <MiniCalendar blockedRanges={blockedByUnit[unit.id]!.blocked} roomRanges={blockedByUnit[unit.id]!.rooms} />
          ) : (
            <Skeleton className="mt-2 h-40 w-full" />
          )
        )}
      </CardContent>
    </Card>
  );
}

/* Mini Calendar for availability preview */
function MiniCalendar({ blockedRanges, roomRanges }: { blockedRanges: BlockedRange[]; roomRanges: BlockedRange[][] | null }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [arrival, setArrival] = useState<string | null>(null);
  const start = startOfMonth(month);
  const end = endOfMonth(month);
  const days = eachDayOfInterval({ start, end });
  const startDow = getDay(start);

  const isBlocked = (d: string) => blockedRanges.some((r) => d >= r.start && d < r.end);

  // How long one single room stays free from the chosen arrival date — the
  // booking engine never splits a stay across rooms, so neither do we.
  const stay = useMemo(
    () => (arrival && roomRanges ? longestStayFrom(roomRanges, arrival) : null),
    [arrival, roomRanges],
  );
  const inStay = (d: string) => !!stay && !!arrival && d > arrival && (stay.checkOut === null || d < stay.checkOut);

  return (
    <div className="mt-2 rounded-lg border p-3 bg-muted/20 space-y-2">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Previous month" onClick={() => setMonth((m) => subMonths(m, 1))}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        <span className="text-xs font-medium">{format(month, "MMMM yyyy")}</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" aria-label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <span key={d} className="font-medium">{d}</span>
        ))}
        {Array.from({ length: startDow }).map((_, i) => <span key={`e-${i}`} />)}
        {days.map((day) => {
          const iso = format(day, "yyyy-MM-dd");
          const past = isBefore(day, startOfDay(new Date())) && !isToday(day);
          const blocked = isBlocked(iso);
          const today = isToday(day);
          const picked = arrival === iso;
          const reachable = inStay(iso);
          // After an arrival is picked, nights that would need a room change fade out.
          const outOfReach = !!stay && !!arrival && !picked && !reachable && !blocked && !past && iso > arrival;
          const cls = `rounded py-0.5 text-[11px] ${
            past ? "text-muted-foreground/30" :
            blocked ? "bg-destructive/15 text-destructive line-through" :
            picked ? "bg-primary text-primary-foreground font-bold" :
            reachable ? "bg-primary/15 text-foreground" :
            outOfReach ? "text-muted-foreground/40" :
            today ? "bg-primary/10 text-primary font-bold" :
            "text-foreground"
          }`;
          if (past || blocked || !roomRanges) {
            return <span key={iso} className={cls}>{format(day, "d")}</span>;
          }
          return (
            <button
              key={iso}
              type="button"
              className={`${cls} hover:bg-primary/20 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary`}
              aria-pressed={picked}
              aria-label={`Arrive ${format(day, "d MMMM yyyy")}`}
              onClick={() => setArrival(picked ? null : iso)}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>
      {roomRanges && (
        <p className="text-[11px] text-center text-muted-foreground" aria-live="polite">
          {!arrival || !stay
            ? "Tap your arrival date to see how long you can stay in one room."
            : stay.checkOut === null
              ? `Arriving ${format(new Date(`${arrival}T00:00:00`), "d MMM")}: open-ended, nothing booked after you yet.`
              : `Arriving ${format(new Date(`${arrival}T00:00:00`), "d MMM")}: up to ${stay.nights} night${stay.nights === 1 ? "" : "s"}, check out by ${format(new Date(`${stay.checkOut}T00:00:00`), "d MMM")}.`}
        </p>
      )}
      <div className="flex gap-3 text-[10px] text-muted-foreground justify-center">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-destructive/30" /> Unavailable</span>
        {arrival && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary/40" /> Your stay</span>}
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary/30" /> Today</span>
      </div>
    </div>
  );
}

function UnitPhotoCarousel({ photos, name }: { photos: string[]; name: string }) {
  const [api, setApi] = useState<CarouselApi>();
  const hasMultiple = photos.length > 1;

  if (!hasMultiple) {
    return (
      <div className="aspect-[16/9] overflow-hidden">
        <img src={photos[0]} alt={`${name} accommodation`} className="w-full h-full object-cover" loading="lazy" />
      </div>
    );
  }

  return (
    <div className="relative group">
      <Carousel setApi={setApi} opts={{ loop: true }}>
        <CarouselContent>
          {photos.map((src, i) => (
            <CarouselItem key={i}>
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src={src}
                  alt={`${name} photo ${i + 1} of ${photos.length}`}
                  className="w-full h-full object-cover"
                  loading={i === 0 ? "eager" : "lazy"}
                />
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious
          className="left-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
          aria-label="Previous photo"
        />
        <CarouselNext
          className="right-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
          aria-label="Next photo"
        />
      </Carousel>
      <div className="absolute bottom-1 left-0 right-0">
        <CarouselDots api={api} count={photos.length} />
      </div>
    </div>
  );
}
