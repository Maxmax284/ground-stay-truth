import { describe, expect, it } from "vitest";
import { canCreateManualBalance, isManualBalanceLink, remainingBalance, isDepositCollection } from "../../../supabase/functions/_shared/depositOnly";

const manual = { collect: "balance", payment_type: "balance", created_via: "create-payment-link", role: "manager", manual_balance: true, fee_acknowledged: true };
describe("manual balance exception", () => {
  it("keeps guest self-service deposit-only", () => expect(isDepositCollection("balance")).toBe(false));
  it("requires explicit manager/admin fee confirmation", () => {
    expect(canCreateManualBalance("manager", true)).toBe(true);
    expect(canCreateManualBalance("admin", true)).toBe(true);
    expect(canCreateManualBalance("manager", false)).toBe(false);
    expect(canCreateManualBalance("front_desk", true)).toBe(false);
    expect(canCreateManualBalance("guest", true)).toBe(false);
  });
  it("allows only newly authorized manual balance links, not old automatic ones", () => {
    expect(isManualBalanceLink(manual)).toBe(true);
    expect(isManualBalanceLink({ collect: "balance", payment_type: "balance" })).toBe(false);
    expect(isManualBalanceLink({ ...manual, manual_balance: false })).toBe(false);
    expect(isManualBalanceLink({ ...manual, fee_acknowledged: false })).toBe(false);
    expect(isManualBalanceLink({ ...manual, role: "guest" })).toBe(false);
    expect(isManualBalanceLink({ ...manual, collect: "full" })).toBe(false);
  });
  it("collects only remaining money, never counts pending money as paid", () => {
    expect(remainingBalance(10000, [{ amount: 2000, status: "recorded", payment_type: "deposit" }, { amount: 8000, status: "pending", payment_type: "balance" }])).toBe(8000);
  });
  it("includes pickup obligations and recorded refunds", () => {
    expect(remainingBalance(10000, [{ amount: 2000, status: "partially_refunded", refund_amount: 500 }, { amount: 600, status: "pending", payment_type: "addon" }])).toBe(9100);
  });
  it("rechecks the reduced amount after a reception payment", () => {
    expect(remainingBalance(10000, [{ amount: 2000, status: "recorded" }, { amount: 3000, status: "recorded" }])).toBe(5000);
    expect(remainingBalance(10000, [{ amount: 10000, status: "recorded" }])).toBe(0);
  });
});
