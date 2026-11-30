import { describe, expect, it } from "vitest";
import { depositCheckoutAmount, isDepositCollection, isDepositLink } from "../../../supabase/functions/_shared/depositOnly";

describe("deposit-only online payment policy", () => {
  it("allows booking deposits", () => {
    expect(isDepositCollection("deposit")).toBe(true);
    expect(isDepositCollection(undefined)).toBe(true);
    expect(depositCheckoutAmount(10000, 20)).toBe(2000);
  });
  it("rejects remaining balance collection", () => {
    expect(isDepositCollection("balance")).toBe(false);
    expect(isDepositLink({ collect: "balance", payment_type: "balance" })).toBe(false);
  });
  it("rejects full payment collection", () => {
    expect(isDepositCollection("full")).toBe(false);
    expect(isDepositLink({ collect: "full", payment_type: "balance" })).toBe(false);
  });
  it("keeps security deposits and add-ons out of online checkout", () => {
    expect(isDepositCollection("security_deposit")).toBe(false);
    expect(isDepositCollection("addon")).toBe(false);
  });
  it("cannot disguise a remaining balance as a custom deposit", () => {
    expect(depositCheckoutAmount(10000, 20, 8000)).toBeNull();
    expect(depositCheckoutAmount(10000, 20, 10000)).toBeNull();
    expect(depositCheckoutAmount(10000, 20, 2001)).toBeNull();
    expect(depositCheckoutAmount(10000, 20, 1500)).toBe(1500);
  });
  it("never collects the full stay as a 100% deposit", () => {
    expect(depositCheckoutAmount(10000, 100)).toBeNull();
    expect(depositCheckoutAmount(10000, 101)).toBeNull();
  });
  it("requires explicit deposit metadata for old links", () => {
    expect(isDepositLink({ collect: "deposit", payment_type: "deposit" })).toBe(true);
    expect(isDepositLink({ collect: "deposit", payment_type: "balance" })).toBe(false);
    expect(isDepositLink({})).toBe(false);
    expect(isDepositLink(null)).toBe(false);
  });
  it.each([NaN, Infinity, -1, 0])("rejects invalid totals (%s)", total => {
    expect(depositCheckoutAmount(total, 20)).toBeNull();
  });
  it.each([NaN, Infinity, -1, "bad"])("rejects invalid custom deposits (%s)", amount => {
    expect(depositCheckoutAmount(10000, 20, amount)).toBeNull();
  });
});