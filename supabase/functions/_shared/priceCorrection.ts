// Price correction on a booking that already has money recorded.
//
// BUSINESS-CRITICAL. One rule set, shared by the edge function (authoritative)
// and the staff dialog (preview only), so the screen never promises something
// the server will refuse.
//
// Rules:
//   - Only live bookings (not cancelled / completed / no-show).
//   - Only once a payment is recorded — before that, the normal discount tool
//     applies and recomputes the deposit.
//   - The new total may never drop below the room money already kept, so a
//     correction can never create a refund. Refunds stay in the refund flow.

export type CorrectionPayment = {
  amount: number | string | null;
  status?: string | null | undefined;
  payment_type?: string | null;
  refund_amount?: number | string | null;
};

export type CorrectionFailure =
  | "TERMINAL_STATE"
  | "INVALID_TOTAL"
  | "NO_CHANGE"
  | "NO_PAYMENT_YET"
  | "NEEDS_REFUND";

export type CorrectionDecision =
  | {
      ok: true;
      adjustmentType: "discount" | "surcharge";
      amount: number;
      oldTotal: number;
      newTotal: number;
      roomPaid: number;
    }
  | { ok: false; code: CorrectionFailure; message: string; roomPaid: number };

const TERMINAL_STATES = new Set(["cancelled", "completed", "no_show"]);
// Statuses where money was actually taken (some of it may since be refunded).
const MONEY_TAKEN = new Set([
  "recorded",
  "partially_refunded",
  "refunded",
  "succeeded",
  "captured",
  "completed",
]);
// Money that is not part of the room total.
const NOT_ROOM_MONEY = new Set(["addon", "security_deposit", "booking_fee"]);

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Room money still held for this booking: received minus refunded. */
export function roomMoneyKept(payments: CorrectionPayment[] | null | undefined): number {
  const sum = (payments ?? [])
    .filter((p) => MONEY_TAKEN.has(String(p.status ?? "")))
    .filter((p) => !NOT_ROOM_MONEY.has(String(p.payment_type ?? "deposit")))
    .reduce((s, p) => s + Math.max(0, Number(p.amount ?? 0) - Number(p.refund_amount ?? 0)), 0);
  return round2(sum);
}

/** True when the booking has reached the point where the discount tool locks. */
export function hasMoneyRecorded(payments: CorrectionPayment[] | null | undefined): boolean {
  return (payments ?? []).some((p) =>
    ["recorded", "partially_refunded", "succeeded", "captured", "completed"].includes(String(p.status ?? ""))
  );
}

export function decidePriceCorrection(input: {
  state: string | null | undefined;
  currentTotal: number;
  newTotal: number;
  payments: CorrectionPayment[] | null | undefined;
}): CorrectionDecision {
  const roomPaid = roomMoneyKept(input.payments);
  const fail = (code: CorrectionFailure, message: string): CorrectionDecision => ({ ok: false, code, message, roomPaid });

  if (input.state && TERMINAL_STATES.has(input.state)) {
    return fail("TERMINAL_STATE", `This booking is ${String(input.state).replace("_", " ")} — its price can no longer be changed.`);
  }
  if (!hasMoneyRecorded(input.payments)) {
    return fail("NO_PAYMENT_YET", "No payment is recorded yet — use Apply discount instead.");
  }
  const oldTotal = round2(Number(input.currentTotal));
  const newTotal = round2(Number(input.newTotal));
  if (!Number.isFinite(newTotal) || newTotal <= 0 || !Number.isFinite(oldTotal) || oldTotal < 0) {
    return fail("INVALID_TOTAL", "Enter a new total above zero.");
  }
  if (newTotal === oldTotal) {
    return fail("NO_CHANGE", "That is already the booking total.");
  }
  if (newTotal < roomPaid) {
    return fail("NEEDS_REFUND", "The new total is less than what has already been paid. That needs a refund — use the refund workflow.");
  }
  return {
    ok: true,
    adjustmentType: newTotal < oldTotal ? "discount" : "surcharge",
    amount: round2(Math.abs(oldTotal - newTotal)),
    oldTotal,
    newTotal,
    roomPaid,
  };
}
