/**
 * Weekly reconciliation — compares what a booking should have collected with
 * the payments actually recorded on it. Read-only maths: nothing here writes.
 *
 * Two balances are worked out on purpose:
 *  - `ledgerBalance`: price + live add-ons, minus the money actually kept
 *    (received minus what was refunded from it).
 *  - `appBalance`: what the booking screens show today (calculateOutstanding).
 * When they disagree the booking is flagged, so the screens are never trusted
 * blindly.
 */
import { calculateOutstanding, getPaymentProvenance, isPaymentReceived } from "@/lib/paymentTypes";

export type ReconPayment = {
  amount: number;
  status: string;
  refund_amount?: number | null;
  payment_type?: string | null;
  method?: string | null | undefined;
  provider?: string | null | undefined;
  has_provider_session?: boolean | null;
  created_at?: string | null;
};

export type ReconBooking = {
  booking_id: string;
  state: string;
  check_in: string;
  check_out: string;
  total_price: number | null;
  pay_on_arrival: boolean;
  unit_name: string | null;
  guest_name: string | null;
  payments: ReconPayment[];
};

export type ReconFlag =
  | "overpaid"
  | "unpaid_after_checkout"
  | "money_held_on_cancelled"
  | "no_payment_recorded"
  | "no_price"
  | "unverified_card"
  | "balance_mismatch";

export type ReconStatus = "attention" | "due" | "settled" | "closed";

export type ReconResult = {
  /** Price plus live add-ons. 0 for a cancelled or no-show booking. */
  expected: number;
  /** Money actually kept: received, minus refunds taken out of it. */
  kept: number;
  refunded: number;
  ledgerBalance: number;
  ledgerCredit: number;
  appBalance: number;
  flags: ReconFlag[];
  status: ReconStatus;
};

const CLOSED_STATES = ["cancelled", "no_show"];
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Under 1 baht either way is rounding dust, same rule as the booking screens. */
const dust = (n: number) => (Math.abs(n) < 1 ? 0 : n);

export function reconcileBooking(b: ReconBooking): ReconResult {
  const payments = (b.payments ?? []).map((p) => ({
    ...p,
    amount: Number(p.amount ?? 0),
    refund_amount: p.refund_amount == null ? null : Number(p.refund_amount),
  }));
  const fin = calculateOutstanding(b.total_price, payments);
  const closed = CLOSED_STATES.includes(b.state);

  const received = payments.filter((p) => isPaymentReceived(p.status));
  const kept = round2(
    received.reduce(
      (s, p) => s + p.amount - (p.status === "partially_refunded" ? Number(p.refund_amount ?? 0) : 0),
      0,
    ),
  );
  const refunded = round2(
    payments
      .filter((p) => p.status === "refunded" || p.status === "partially_refunded")
      .reduce((s, p) => s + Number(p.refund_amount ?? 0), 0),
  );

  const expected = closed ? 0 : fin.grandTotal;
  const diff = dust(round2(expected - kept));
  const ledgerBalance = closed ? 0 : Math.max(0, diff);
  const ledgerCredit = closed ? 0 : Math.max(0, -diff);
  const appBalance = closed ? 0 : fin.outstanding;

  const flags: ReconFlag[] = [];
  if (closed) {
    if (kept >= 1) flags.push("money_held_on_cancelled");
  } else {
    if (b.total_price == null || Number(b.total_price) <= 0) flags.push("no_price");
    if (ledgerCredit > 0) flags.push("overpaid");
    if (b.state === "completed" && ledgerBalance > 0) flags.push("unpaid_after_checkout");
    if (
      (b.state === "confirmed" || b.state === "checked_in") &&
      expected > 0 &&
      kept === 0 &&
      !b.pay_on_arrival &&
      !payments.some((p) => p.status === "waived")
    ) {
      flags.push("no_payment_recorded");
    }
    if (Math.abs(appBalance - ledgerBalance) >= 1) flags.push("balance_mismatch");
  }
  if (
    received.some(
      (p) =>
        getPaymentProvenance({
          provider: p.provider,
          method: p.method,
          status: p.status,
          provider_session_id: p.has_provider_session ? "present" : null,
        }).kind === "unverified_legacy",
    )
  ) {
    flags.push("unverified_card");
  }

  const status: ReconStatus = flags.length
    ? "attention"
    : closed
      ? "closed"
      : ledgerBalance > 0
        ? "due"
        : "settled";

  return { expected, kept, refunded, ledgerBalance, ledgerCredit, appBalance, flags, status };
}

export function summarize(results: ReconResult[]) {
  return {
    total: results.length,
    attention: results.filter((r) => r.status === "attention").length,
    settled: results.filter((r) => r.status === "settled").length,
    outstanding: round2(results.reduce((s, r) => s + r.ledgerBalance, 0)),
    kept: round2(results.reduce((s, r) => s + r.kept, 0)),
  };
}

// ── Week helpers (camp time, UTC+7, weeks start Monday) ──────────────────────

const DAY = 24 * 60 * 60 * 1000;
const isDateString = (s: string | null | undefined): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Today's date at camp (Asia/Bangkok has no daylight saving: always UTC+7). */
export function campToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Monday of the week holding `date`. An invalid date falls back to this week. */
export function weekStart(date: string | null | undefined, now: Date = new Date()): string {
  const base = isDateString(date) ? date : campToday(now);
  const dow = new Date(`${base}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(base, -((dow + 6) % 7));
}
