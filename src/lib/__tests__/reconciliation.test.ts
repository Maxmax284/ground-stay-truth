import { describe, it, expect } from "vitest";
import { reconcileBooking, summarize, weekStart, campToday, addDays, type ReconBooking } from "@/lib/reconciliation";

const booking = (over: Partial<ReconBooking>): ReconBooking => ({
  booking_id: "b1",
  state: "confirmed",
  check_in: "2027-01-04",
  check_out: "2027-01-08",
  total_price: 10000,
  pay_on_arrival: false,
  unit_name: "Single 1",
  guest_name: "Test Guest",
  payments: [],
  ...over,
});
const stripe = (amount: number, type = "deposit") => ({
  amount, status: "recorded", payment_type: type, method: "card", provider: "stripe", has_provider_session: true,
});
const cash = (amount: number, type = "balance") => ({
  amount, status: "recorded", payment_type: type, method: "cash", provider: "manual",
});

describe("reconcileBooking", () => {
  it("deposit paid, balance due at reception is normal, not a problem", () => {
    const r = reconcileBooking(booking({ payments: [stripe(2000)] }));
    expect(r).toMatchObject({ expected: 10000, kept: 2000, ledgerBalance: 8000, ledgerCredit: 0, status: "due", flags: [] });
  });

  it("fully paid booking is settled", () => {
    const r = reconcileBooking(booking({ state: "completed", payments: [stripe(2000), cash(8000)] }));
    expect(r).toMatchObject({ ledgerBalance: 0, status: "settled", flags: [] });
  });

  it("pending and cancelled rows are not money", () => {
    const r = reconcileBooking(booking({
      state: "pending_deposit",
      payments: [{ amount: 2000, status: "pending", payment_type: "deposit" }, { amount: 2000, status: "cancelled", payment_type: "deposit" }],
    }));
    expect(r).toMatchObject({ kept: 0, ledgerBalance: 10000, status: "due" });
  });

  it("live add-ons are owed on top of the room price", () => {
    const r = reconcileBooking(booking({ payments: [stripe(2000), { amount: 600, status: "pending", payment_type: "addon" }] }));
    expect(r.expected).toBe(10600);
    expect(r.ledgerBalance).toBe(8600);
  });

  it("flags a checked-out guest who still owes", () => {
    const r = reconcileBooking(booking({ state: "completed", payments: [stripe(2000)] }));
    expect(r.flags).toEqual(["unpaid_after_checkout"]);
    expect(r.status).toBe("attention");
  });

  it("flags an overpayment", () => {
    const r = reconcileBooking(booking({ payments: [stripe(2000), cash(8500)] }));
    expect(r.ledgerCredit).toBe(500);
    expect(r.flags).toContain("overpaid");
  });

  it("flags a confirmed booking with nothing recorded, unless paying on arrival", () => {
    expect(reconcileBooking(booking({})).flags).toEqual(["no_payment_recorded"]);
    expect(reconcileBooking(booking({ pay_on_arrival: true })).flags).toEqual([]);
  });

  it("flags a live booking with no price", () => {
    expect(reconcileBooking(booking({ state: "inquiry", total_price: null })).flags).toEqual(["no_price"]);
  });

  it("flags money still held on a cancelled booking, and owes nothing", () => {
    const held = reconcileBooking(booking({ state: "cancelled", payments: [stripe(2000)] }));
    expect(held).toMatchObject({ expected: 0, ledgerBalance: 0, flags: ["money_held_on_cancelled"], status: "attention" });
    const refunded = reconcileBooking(booking({
      state: "cancelled",
      payments: [{ ...stripe(2000), status: "refunded", refund_amount: 2000 }],
    }));
    expect(refunded).toMatchObject({ kept: 0, refunded: 2000, flags: [], status: "closed" });
  });

  it("a partial refund reduces what was kept", () => {
    const r = reconcileBooking(booking({ payments: [{ ...stripe(2000), status: "partially_refunded", refund_amount: 500 }] }));
    expect(r.kept).toBe(1500);
    expect(r.ledgerBalance).toBe(8500);
    expect(r.flags).toEqual([]);
  });

  it("flags when the booking screens show a different balance than the ledger", () => {
    // A fully refunded deposit on a live booking: 10,000 is owed, nothing kept.
    const r = reconcileBooking(booking({
      pay_on_arrival: true,
      payments: [{ ...stripe(2000), status: "refunded", refund_amount: 2000 }],
    }));
    expect(r.ledgerBalance).toBe(10000);
    expect(r.appBalance).not.toBe(10000);
    expect(r.flags).toContain("balance_mismatch");
  });

  it("flags a manual card entry with no provider proof", () => {
    const r = reconcileBooking(booking({ payments: [{ amount: 10000, status: "recorded", payment_type: "balance", method: "card", provider: "manual" }] }));
    expect(r.flags).toEqual(["unverified_card"]);
  });

  it("ignores rounding dust under one baht", () => {
    const r = reconcileBooking(booking({ total_price: 10000.34, payments: [stripe(2000), cash(8000)] }));
    expect(r).toMatchObject({ ledgerBalance: 0, status: "settled" });
  });
});

describe("summarize", () => {
  it("totals what is owed and kept", () => {
    const rs = [
      reconcileBooking(booking({ payments: [stripe(2000)] })),
      reconcileBooking(booking({ state: "completed", payments: [stripe(2000)] })),
      reconcileBooking(booking({ state: "completed", payments: [stripe(2000), cash(8000)] })),
    ];
    expect(summarize(rs)).toEqual({ total: 3, attention: 1, settled: 1, outstanding: 16000, kept: 14000 });
  });
});

describe("week helpers", () => {
  it("weeks start on Monday", () => {
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // a Monday
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // Sunday
    expect(weekStart("2026-12-28")).toBe("2026-12-28");
  });
  it("uses camp time, not UTC, for today", () => {
    expect(campToday(new Date("2026-12-20T18:30:00Z"))).toBe("2026-12-21");
    expect(weekStart(null, new Date("2026-12-20T18:30:00Z"))).toBe("2026-12-21");
    expect(weekStart("garbage", new Date("2026-12-20T10:00:00Z"))).toBe("2026-12-14");
  });
  it("adds days across a year end", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });
});
