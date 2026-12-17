/**
 * OpenRail Slice 1 — Stripe baseline (characterisation) tests.
 *
 * These pin how payments behave TODAY, before any adapter work, so a later
 * refactor that changes Stripe behaviour fails loudly. Synthetic data only:
 * no provider call, no database, no guest data.
 *
 * Importable rules are executed. Rules written inline in backend functions
 * are mirrored with synthetic numbers and "source pinned": the test fails if
 * the exact production line changes. A source pin proves the code is
 * unchanged, not that it behaves correctly at runtime.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  depositCheckoutAmount,
  isDepositLink,
  isManualBalanceLink,
  remainingBalance,
} from "../../../supabase/functions/_shared/depositOnly";
import {
  linkPaymentKey,
  planCheckoutPending,
  planSettlement,
  sessionPaymentKey,
  type SessionPaymentRow,
} from "../../../supabase/functions/_shared/sessionPayment";
import { calculateOutstanding, getPaymentProvenance, isPaymentReceived } from "@/lib/paymentTypes";
import { assertRecordableOfflinePayment, isOfflinePaymentMethod } from "@/lib/offlinePayments";

const source = (fn: string) => readFileSync(join(process.cwd(), "supabase/functions", fn, "index.ts"), "utf8");
const flat = (s: string) => s.replace(/\s+/g, " ");

describe("open legacy links", () => {
  const depositMeta = { collect: "deposit", payment_type: "deposit" };

  it("a deposit link up to 20% of the booking is still payable", () => {
    expect(isDepositLink(depositMeta)).toBe(true);
    expect(depositCheckoutAmount(28655, 20)).toBe(5731);
    expect(depositCheckoutAmount(28655, 20, 5731)).toBe(5731);
  });

  it("an old balance or full link without the manual-exception stamp is not a payable link", () => {
    for (const meta of [
      { collect: "balance", payment_type: "balance" },
      { collect: "full", payment_type: "balance" },
      { collect: "balance", payment_type: "balance", created_via: "modify-stay" },
      {},
      null,
    ]) {
      expect(isDepositLink(meta)).toBe(false);
      expect(isManualBalanceLink(meta)).toBe(false);
    }
  });

  it("a deposit link asking for more than the deposit is refused", () => {
    expect(depositCheckoutAmount(28655, 20, 5732)).toBeNull();
    expect(depositCheckoutAmount(28655, 100)).toBeNull();
  });

  it("blocked links are refused only at lookup and checkout, so paid ones can still be verified", () => {
    const src = flat(source("guest-payment-link"));
    expect(src).toContain('if (action === "lookup" || action === "checkout") {');
    expect(src).toContain('return jsonResponse(req, { status: "reception_only", error: "deposit_only"');
  });

  it("revoked and expired links answer before any checkout is created", () => {
    const src = flat(source("guest-payment-link"));
    const revoked = src.indexOf('return jsonResponse(req, { status: "revoked", summary }, 410);');
    const expired = src.indexOf('return jsonResponse(req, { status: "expired", summary }, 410);');
    const create = src.lastIndexOf("stripe.checkout.sessions.create(");
    expect(revoked).toBeGreaterThan(-1);
    expect(expired).toBeGreaterThan(revoked);
    expect(create).toBeGreaterThan(expired);
  });
});

describe("overlapping attempts on one link", () => {
  const KEY = linkPaymentKey("link-1", 5731);
  const obligation: SessionPaymentRow = { id: "owed", status: "pending", provider_session_id: null, idempotency_key: null };
  const abandoned: SessionPaymentRow = { id: "try1", status: "pending", provider_session_id: "cs_1", idempotency_key: KEY };

  it("a second checkout re-uses the abandoned row instead of adding a second one", () => {
    expect(planCheckoutPending([obligation, abandoned], "cs_2", KEY)).toEqual({ action: "retarget", id: "try1" });
  });

  it("payment on the second session lands on that same row", () => {
    expect(planSettlement([obligation, abandoned], "cs_2", KEY)).toEqual({ action: "update", id: "try1" });
  });

  it("the unpaid obligation row is never turned into a provider payment", () => {
    expect(planSettlement([obligation], "cs_9", KEY)).toEqual({ action: "insert" });
  });

  it("a paid link never lends its row or key to a later session", () => {
    const paid = { ...abandoned, status: "recorded" };
    expect(planSettlement([paid], "cs_2", KEY)).toEqual({ action: "insert" });
    expect(planCheckoutPending([paid], "cs_2", KEY)).toEqual({ action: "insert", key: sessionPaymentKey("cs_2") });
  });

  it("ledger keys keep today's formats", () => {
    expect(KEY).toBe("paylink_link-1_5731");
    expect(sessionPaymentKey("cs_2")).toBe("stripe_cs_2");
  });
});

describe("duplicate and late paid notices", () => {
  it("the same paid session delivered twice is recorded once", () => {
    const paid: SessionPaymentRow = { id: "p1", status: "recorded", provider_session_id: "cs_1", idempotency_key: "k" };
    expect(planSettlement([paid], "cs_1", "k")).toEqual({ action: "already_recorded", id: "p1" });
  });

  it("a repeated provider notice is acknowledged and skipped", () => {
    const src = flat(source("payment-webhook"));
    expect(src).toContain('if (eventLogError.code === "23505") {');
    expect(src).toContain("JSON.stringify({ received: true, duplicate: true })");
  });

  it("notices are only trusted after the signature check", () => {
    const src = flat(source("payment-webhook"));
    expect(src).toContain('if (!signature) throw new Error("Missing stripe-signature header");');
    expect(src).toContain("await stripe.webhooks.constructEventAsync(body, signature, webhookSecret)");
  });

  it("a paid notice after the first attempt expired still finds its row", () => {
    const expired: SessionPaymentRow = { id: "try1", status: "cancelled", provider_session_id: "cs_1", idempotency_key: "k" };
    expect(planSettlement([expired], "cs_1", "k")).toEqual({ action: "update", id: "try1" });
    expect(planSettlement([expired], "cs_2", "k")).toEqual({ action: "update", id: "try1" });
  });

  it("a paid notice for a booking no longer awaiting its deposit records the money and leaves the booking state alone", () => {
    const src = flat(source("payment-webhook"));
    const record = src.indexOf("await settlePaidSession(adminClient, {");
    const guard = src.indexOf('if (booking.state !== "pending_deposit") {');
    const confirm = src.indexOf('.update({ state: "confirmed" })');
    expect(record).toBeGreaterThan(-1);
    expect(guard).toBeGreaterThan(record);
    expect(confirm).toBeGreaterThan(guard);
    expect(src).toContain('.eq("state", "pending_deposit"); // Optimistic lock');
  });
});

describe("booking expiry", () => {
  const src = flat(source("expire-stale-bookings"));

  it("a booking with a recorded or pending payment row is not cancelled for a missed deadline", () => {
    expect(src).toContain('.in("booking_id", staleDepositIds) .in("status", ["recorded", "pending"]);');
    expect(src).toContain("const unpaidStaleDeposits = (staleDeposits ?? []).filter((b: any) => !paidBookingIds.has(b.id));");
  });

  it("an expired deposit attempt cancels the booking only when no other payment is on file", () => {
    expect(src).toContain('.update({ status: "cancelled", provider_status: "expired" })');
    expect(src).toContain("if (!otherPayments || otherPayments.length === 0) {");
  });

  it("cancellation only applies to bookings still awaiting a deposit", () => {
    expect(src.match(/\.update\(\{ state: "cancelled" \}\) \.eq\("id", [a-z._]+\) \.eq\("state", "pending_deposit"\)/g)?.length).toBe(2);
  });
});

describe("refunds", () => {
  // Mirror of the arithmetic in refund-payment (pinned below).
  const plan = (paymentId: string, amount: number, already: number, refund: number) => {
    const total = already + refund;
    if (total > amount + 0.001) return { error: "exceeds" as const };
    const full = Math.abs(total - amount) < 0.01;
    return { total, status: full ? "refunded" : "partially_refunded", key: `refund_${paymentId}_${Math.round(total * 100)}` };
  };

  it("partial then full refund add up and each gets its own key", () => {
    expect(plan("p1", 5731, 0, 2000)).toEqual({ total: 2000, status: "partially_refunded", key: "refund_p1_200000" });
    expect(plan("p1", 5731, 2000, 3731)).toEqual({ total: 5731, status: "refunded", key: "refund_p1_573100" });
  });

  it("repeating the same refund produces the same key", () => {
    expect(plan("p1", 5731, 0, 2000)).toEqual(plan("p1", 5731, 0, 2000));
  });

  it("a refund larger than what is left is refused", () => {
    expect(plan("p1", 5731, 2000, 3732)).toEqual({ error: "exceeds" });
  });

  it("production still uses this arithmetic, admin-only, and labels non-provider refunds", () => {
    const src = flat(source("refund-payment"));
    expect(src).toContain('if (!adminRole) return jsonResponse(req, { error: "Forbidden — admin only" }, 403);');
    expect(src).toContain('if (!["recorded", "partially_refunded"].includes(payment.status)) {');
    expect(src).toContain("if (newTotalRefund > Number(payment.amount) + 0.001) {");
    expect(src).toContain("const isFullRefund = Math.abs(newTotalRefund - Number(payment.amount)) < 0.01;");
    expect(src).toContain("const idempotencyKey = `refund_${payment.id}_${Math.round(newTotalRefund * 100)}`;");
    expect(src).toContain('if (payment.provider !== "stripe" || !payment.provider_transaction_id) {');
    expect(src).toContain("[Manual record — no provider call]");
  });

  it("a partial refund raises what the guest owes by exactly that amount", () => {
    const before = [{ amount: 5731, status: "recorded", payment_type: "deposit" }];
    const after = [{ amount: 5731, status: "partially_refunded", refund_amount: 2000, payment_type: "deposit" }];
    expect(calculateOutstanding(28655, before).outstanding).toBe(22924);
    expect(calculateOutstanding(28655, after).outstanding).toBe(24924);
    expect(remainingBalance(28655, after)).toBe(24924);
  });
});

describe("reception cash and transfers", () => {
  it("cash and bank transfer are recordable; card and provider methods are not", () => {
    for (const m of ["cash", "bank_transfer"]) expect(isOfflinePaymentMethod(m)).toBe(true);
    for (const m of ["card", "stripe", "promptpay"]) {
      expect(() => assertRecordableOfflinePayment({ amount: 100, method: m })).toThrow("METHOD_NOT_OFFLINE");
    }
  });

  it("a reception payment is never shown as provider-verified", () => {
    expect(getPaymentProvenance({ provider: "manual", method: "cash", status: "recorded" }).kind).toBe("manual_recorded");
    expect(getPaymentProvenance({ provider: "manual", method: "bank_transfer", status: "recorded" }).kind).toBe("manual_recorded");
    expect(getPaymentProvenance({ provider: "manual", method: "card", status: "recorded" }).kind).toBe("unverified_legacy");
    expect(getPaymentProvenance({ provider: "stripe", method: "card", status: "recorded", provider_session_id: "cs_1" }).kind).toBe("verified_stripe");
  });

  it("reception money cannot exceed what is owed", () => {
    expect(() => assertRecordableOfflinePayment({ amount: 23000, method: "cash", outstanding: 22924 })).toThrow("AMOUNT_EXCEEDS_OUTSTANDING");
    expect(() => assertRecordableOfflinePayment({ amount: 22924, method: "cash", outstanding: 22924 })).not.toThrow();
  });

  it("only recorded money counts as received; unpaid obligations and abandoned attempts do not", () => {
    expect(isPaymentReceived("recorded")).toBe(true);
    expect(isPaymentReceived("partially_refunded")).toBe(true);
    for (const s of ["pending", "cancelled", "waived", "refunded"]) expect(isPaymentReceived(s)).toBe(false);
    const rows = [
      { amount: 5731, status: "pending", payment_type: "deposit" },
      { amount: 5731, status: "cancelled", payment_type: "deposit" },
    ];
    expect(calculateOutstanding(28655, rows).outstanding).toBe(28655);
  });
});
