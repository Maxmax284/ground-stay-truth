import { describe, expect, it } from "vitest";
import { decidePriceCorrection, roomMoneyKept } from "../../../supabase/functions/_shared/priceCorrection";

const deposit = { amount: 10092, status: "recorded", payment_type: "deposit" };

describe("price correction after payment", () => {
  it("lowers the price and keeps the paid deposit", () => {
    const d = decidePriceCorrection({ state: "confirmed", currentTotal: 50461.6, newTotal: 30637.4, payments: [deposit] });
    expect(d).toMatchObject({ ok: true, adjustmentType: "discount", amount: 19824.2, newTotal: 30637.4, roomPaid: 10092 });
  });

  it("allows a correction upwards as a surcharge", () => {
    const d = decidePriceCorrection({ state: "confirmed", currentTotal: 20000, newTotal: 21000, payments: [deposit] });
    expect(d).toMatchObject({ ok: true, adjustmentType: "surcharge", amount: 1000 });
  });

  it("refuses a total below what is already paid — that is a refund", () => {
    const d = decidePriceCorrection({ state: "confirmed", currentTotal: 50461.6, newTotal: 10091.99, payments: [deposit] });
    expect(d).toMatchObject({ ok: false, code: "NEEDS_REFUND" });
  });

  it("allows a total exactly equal to what is paid", () => {
    expect(decidePriceCorrection({ state: "checked_in", currentTotal: 50461.6, newTotal: 10092, payments: [deposit] }).ok).toBe(true);
  });

  it("is not available before any payment is recorded", () => {
    const pending = [{ amount: 10092.32, status: "pending", payment_type: "deposit" }];
    expect(decidePriceCorrection({ state: "pending_deposit", currentTotal: 50461.6, newTotal: 30000, payments: pending }))
      .toMatchObject({ ok: false, code: "NO_PAYMENT_YET" });
  });

  it.each(["cancelled", "completed", "no_show"])("is locked on a %s booking", (state) => {
    expect(decidePriceCorrection({ state, currentTotal: 50000, newTotal: 30000, payments: [deposit] }))
      .toMatchObject({ ok: false, code: "TERMINAL_STATE" });
  });

  it.each([0, -5, NaN, Infinity])("rejects an invalid total (%s)", (newTotal) => {
    expect(decidePriceCorrection({ state: "confirmed", currentTotal: 50000, newTotal, payments: [deposit] }))
      .toMatchObject({ ok: false, code: "INVALID_TOTAL" });
  });

  it("rejects an unchanged total", () => {
    expect(decidePriceCorrection({ state: "confirmed", currentTotal: 50000, newTotal: 50000, payments: [deposit] }))
      .toMatchObject({ ok: false, code: "NO_CHANGE" });
  });

  it("counts only room money still held: refunds come off, add-ons and pending rows do not count", () => {
    expect(roomMoneyKept([
      deposit,
      { amount: 5000, status: "partially_refunded", payment_type: "balance", refund_amount: 2000 },
      { amount: 800, status: "recorded", payment_type: "addon" },
      { amount: 10092.32, status: "pending", payment_type: "deposit" },
      { amount: 3000, status: "refunded", payment_type: "balance", refund_amount: 3000 },
    ])).toBe(13092);
  });
});
