// create-payment-link
// Admin / manager / front-desk endpoint that mints a single-use, time-bound
// payment link for a specific booking deposit. Returns the RAW token exactly
// once. Only the SHA-256 hash is stored in the database.
//
// POST { booking_id: string, expires_in_hours?: number, regenerate?: boolean }
// Auth: required, role >= front_desk
// Response: { token, url, expires_at, payment_link_id, amount, currency }
//
// Audit: writes payment_link_events.generated (or .regenerated when revoking
// an existing active link in the same call).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsPreflight,
  jsonResponse,
  getCanonicalSiteUrl,
} from "../_shared/cors.ts";
import { sendAppEmail } from "../_shared/appEmail.ts";
import { isDepositCollection, depositCheckoutAmount, canCreateManualBalance, remainingBalance } from "../_shared/depositOnly.ts";

const DEFAULT_EXPIRY_HOURS = 72;
const MIN_EXPIRY_HOURS = 1;
const MAX_EXPIRY_HOURS = 24 * 14; // 2 weeks max

function generateToken(): string {
  // 32 random bytes -> base64url (43 chars). Cryptographically strong.
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hashToken(raw: string): Promise<string> {
  const enc = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ── Live-mode guardrail ──
// Blocks link creation unless Stripe is on a live key, the webhook signing
// secret is present, AND we have evidence the webhook actually works
// (either webhook_health.last_success_at exists, or the admin has flipped
// the `stripe_live_smoke_test_passed` policy flag after running a smoke test).
async function assertStripeLiveSafe(adminClient: any): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { data: secretRows } = await adminClient
    .from("integration_secrets")
    .select("secret_key, encrypted_value")
    .in("secret_key", ["stripe_secret_key", "stripe_webhook_secret"]);
  const secrets = new Map<string, string>();
  for (const r of secretRows ?? []) secrets.set((r as any).secret_key, String((r as any).encrypted_value ?? ""));

  const sk = secrets.get("stripe_secret_key") ?? "";
  if (!sk || sk.length < 10) return { ok: false, reason: "Stripe secret key is not configured." };
  if (sk.startsWith("sk_test_")) return { ok: false, reason: "Stripe is still in TEST mode. Install the live sk_live_… key before sending guests a payment link." };
  if (!sk.startsWith("sk_live_")) return { ok: false, reason: "Stripe secret key format not recognized as live." };

  const whsec = secrets.get("stripe_webhook_secret") ?? "";
  if (!whsec || whsec.length < 8) return { ok: false, reason: "Stripe webhook signing secret is not configured." };

  const { data: health } = await adminClient
    .from("webhook_health")
    .select("last_success_at")
    .eq("provider", "stripe")
    .maybeSingle();

  const { data: flagRow } = await adminClient
    .from("policy_settings")
    .select("value")
    .eq("key", "stripe_live_smoke_test_passed")
    .is("property_id", null)
    .maybeSingle();
  const smokeOk = flagRow && String(flagRow.value).replace(/^"|"$/g, "").toLowerCase() === "true";

  if (!health?.last_success_at && !smokeOk) {
    return { ok: false, reason: "Live Stripe webhook has never verified a real payment. Run the smoke test before sending guest payment links." };
  }
  return { ok: true };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight(req);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) return jsonResponse(req, { error: "Unauthorized" }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Verify the caller has at least front_desk role.
    const { data: roles } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    const roleSet = new Set((roles ?? []).map((r: any) => r.role));
    const allowedRoles = ["admin", "manager", "front_desk_supervisor", "front_desk"];
    const callerRole = allowedRoles.find((r) => roleSet.has(r));
    if (!callerRole) return jsonResponse(req, { error: "Forbidden" }, 403);

    // Payment safety: refuse to mint a link unless Stripe is live-ready.
    const gate = await assertStripeLiveSafe(adminClient);
    if (!gate.ok) {
      return jsonResponse(req, {
        error: "stripe_not_live_safe",
        message: gate.reason,
        hint: "Settings → Integrations → Stripe. Fix the key/webhook, run the smoke test, then try again.",
      }, 503);
    }


    const body = await req.json().catch(() => ({}));
    const bookingId = String(body.booking_id || "").trim();
    const expiresInHoursRaw = Number(body.expires_in_hours ?? DEFAULT_EXPIRY_HOURS);
    const regenerate = Boolean(body.regenerate);
    if (!isDepositCollection(body.collect) && body.collect !== "balance") {
      return jsonResponse(req, { error: "deposit_only", message: "Online payments are for booking deposits only. Settle the remaining balance at reception." }, 400);
    }
    const collect = body.collect === "balance" ? "balance" : "deposit";
    if (collect === "balance" && !canCreateManualBalance(callerRole, body.fee_acknowledged)) {
      return jsonResponse(req, { error: "manual_balance_confirmation_required", message: "An admin or manager must explicitly confirm the Stripe fee warning." }, 403);
    }
    const overrideAmount = Number(body.amount ?? 0);

    if (!bookingId) return jsonResponse(req, { error: "booking_id required" }, 400);

    const expiresInHours = Math.min(
      Math.max(Number.isFinite(expiresInHoursRaw) ? expiresInHoursRaw : DEFAULT_EXPIRY_HOURS, MIN_EXPIRY_HOURS),
      MAX_EXPIRY_HOURS,
    );

    // Fetch the booking + guest profile (for email auto-send) + unit name
    const { data: booking } = await adminClient
      .from("bookings")
      .select("id, state, total_price, check_in, check_out, num_guests, unit_id, guest_id, property_id, units(name), profiles:guest_id(full_name, email, preferred_language)")
      .eq("id", bookingId)
      .single();

    if (!booking) return jsonResponse(req, { error: "Booking not found" }, 404);

    if (collect === "balance") {
      const { data: accessible, error: accessError } = await userClient.from("bookings").select("id").eq("id", bookingId).maybeSingle();
      if (accessError || !accessible) return jsonResponse(req, { error: "Forbidden" }, 403);
    }

    // SANDBOX ISOLATION — no Stripe object, no guest email, ever, for a fake stay.
    if ((booking as any).property_id) {
      const { data: isSandbox } = await adminClient.rpc("is_sandbox_property", {
        _property_id: (booking as any).property_id,
      });
      if (isSandbox === true) {
        return jsonResponse(req, {
          sandbox: true,
          simulated: true,
          message: "Sandbox booking — payment request simulated, no Stripe link created and no email sent.",
        }, 200);
      }
    }


    // What's payable depends on what we're collecting.
    // - deposit: only pre-arrival states (soft_hold | pending_approval | pending_deposit)
    // Remaining balances and security deposits are collected at reception.
    // Inquiry is allowed for deposit collection — we'll auto-advance it through
    // the workflow to pending_deposit so staff can collect upfront from a fresh inquiry.
    const DEPOSIT_STATES = ["inquiry", "soft_hold", "pending_approval", "pending_deposit"];
    const collectKind = collect;
    const allowedStates = collect === "deposit" ? DEPOSIT_STATES : ["confirmed", "checked_in"];
    if (!allowedStates.includes(booking.state)) {
      return jsonResponse(req, {
        error: "Booking is not in a payable state for this collection type",
        booking_state: booking.state,
        collect: collectKind,
      }, 400);
    }
    // Policies
    const { data: policies } = await adminClient
      .from("policy_settings")
      .select("key, value")
      .in("key", ["deposit_percentage", "currency_code"]);
    const policyMap = new Map(
      (policies ?? []).map((p: any) => [p.key, String(p.value).replace(/^"|"$/g, "")]),
    );
    const depositPercentage = Number(policyMap.get("deposit_percentage") || "20");
    const currencyCode = (policyMap.get("currency_code") || "THB").toLowerCase();
    const total = Number(booking.total_price || 0);
    // Never allow a custom amount to disguise a balance as a deposit.
    if (overrideAmount > 0 && callerRole !== "admin" && callerRole !== "manager") {
      return jsonResponse(req, { error: "Only admins or managers can set a custom amount" }, 403);
    }
    const { data: balancePayments, error: balanceError } = collect === "balance"
      ? await adminClient.from("payments").select("amount, status, refund_amount, payment_type").eq("booking_id", bookingId)
      : { data: [], error: null };
    if (balanceError) return jsonResponse(req, { error: "Could not verify remaining balance" }, 500);
    const amount = collect === "balance" ? remainingBalance(total, balancePayments ?? []) : depositCheckoutAmount(total, depositPercentage, body.amount);
    const paymentTypeForRecord = collect;
    const collectLabel = collect === "balance" ? "Remaining balance" : `Deposit (${depositPercentage}%)`;
    if (amount === null || amount <= 0) {
      return jsonResponse(req, { error: "invalid_deposit_amount", message: "Online collection must not exceed the booking deposit. A deposit percentage below 100% is required." }, 400);
    }


    // Only block when we're trying to collect a deposit that's already settled online.
    if (collect === "deposit") {
      const { data: paid } = await adminClient
        .from("payments")
        .select("id")
        .eq("booking_id", bookingId)
        .eq("status", "recorded")
        .eq("payment_type", "deposit")
        .in("provider", ["stripe", "paddle"])
        .limit(1);
      if (paid && paid.length > 0) {
        return jsonResponse(req, { error: "Deposit already paid online" }, 409);
      }
    }

    // Validate collection and amount before changing any booking state.
    if (collect === "deposit" && booking.state !== "pending_deposit") {
      const { error: advErr } = await adminClient
        .from("bookings")
        .update({ state: "pending_deposit", updated_at: new Date().toISOString() })
        .eq("id", bookingId)
        .in("state", ["inquiry", "soft_hold", "pending_approval"]);
      if (advErr) {
        console.error("[create-payment-link] state advance failed:", advErr);
        return jsonResponse(req, { error: "Could not move booking to pending_deposit" }, 500);
      }
      booking.state = "pending_deposit";
    }

    if (regenerate) {
      await adminClient
        .from("payment_links")
        .update({ revoked_at: new Date().toISOString(), revoked_by: user.id })
        .eq("booking_id", bookingId)
        .is("used_at", null)
        .is("revoked_at", null);
    }

    const rawToken = generateToken();
    const tokenHash = await hashToken(rawToken);
    const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString();

    const { data: link, error: insertErr } = await adminClient
      .from("payment_links")
      .insert({
        booking_id: bookingId,
        token_hash: tokenHash,
        amount,
        currency: currencyCode,
        expires_at: expiresAt,
        created_by: user.id,
        metadata: { created_via: "create-payment-link", role: callerRole, collect, payment_type: paymentTypeForRecord, label: collectLabel, ...(collect === "balance" ? { manual_balance: true, fee_acknowledged: true } : {}) },
      })
      .select()
      .single();


    if (insertErr || !link) {
      console.error("[create-payment-link] insert failed:", insertErr);
      return jsonResponse(req, { error: "Failed to create link" }, 500);
    }

    await adminClient.from("payment_link_events").insert({
      payment_link_id: link.id,
      booking_id: bookingId,
      event_type: regenerate ? "regenerated" : "generated",
      actor_id: user.id,
      actor_role: callerRole,
      context: { expires_in_hours: expiresInHours, amount, currency: currencyCode, collect, manual_balance: collect === "balance" },
    });

    const url = `${getCanonicalSiteUrl()}/pay/${rawToken}`;

    // ── Auto-send: email + guest portal notification (WhatsApp/LINE stay human-gated) ──
    const guest: any = (booking as any).profiles ?? {};
    const unitName = (booking as any).units?.name ?? "Your stay";
    let emailSent = false;
    let notificationCreated = false;

    if (guest.email) {
      try {
        const amountFormatted = `${currencyCode.toUpperCase()} ${amount.toLocaleString()}`;
        const expiresHuman = `in ${expiresInHours}h`;
        const emailResult = await sendAppEmail({
          templateName: "payment_link_sent",
          recipientEmail: guest.email,
          bookingId,
          language: guest.preferred_language || "en",
          idempotencyKey: `paylink-${link.id}`,
          templateData: {
            guest_name: guest.full_name || "",
            unit_name: unitName,
            payment_label: collectLabel,
            amount_formatted: amountFormatted,
            check_in: booking.check_in,
            check_out: booking.check_out,
            payment_url: url,
            expires_at_human: expiresHuman,
          },
        });
        emailSent = emailResult.sent;
      } catch (e) {
        console.error("[create-payment-link] email send failed:", e);
      }
    }

    if (booking.guest_id) {
      try {
        await adminClient.from("notifications").insert({
          user_id: booking.guest_id,
          type: "payment_link",
          reference_id: bookingId,
          message: `Your ${collectLabel.toLowerCase()} link is ready — tap to pay securely.`,
        });
        notificationCreated = true;
      } catch (e) {
        console.error("[create-payment-link] notification insert failed:", e);
      }
    }

    await adminClient.from("payment_link_events").insert({
      payment_link_id: link.id,
      booking_id: bookingId,
      event_type: "auto_dispatched",
      actor_id: user.id,
      actor_role: callerRole,
      context: { email_sent: emailSent, notification_created: notificationCreated, channel: "email+portal" },
    });

    return jsonResponse(req, {
      token: rawToken,
      url,
      expires_at: expiresAt,
      payment_link_id: link.id,
      amount,
      currency: currencyCode,
      collect,
      payment_type: paymentTypeForRecord,
      label: collectLabel,
      email_sent: emailSent,
      notification_created: notificationCreated,
    });

  } catch (err) {
    console.error("[create-payment-link] error:", err);
    return jsonResponse(req, {
      error: err instanceof Error ? err.message : "Unknown error",
    }, 500);
  }
});
