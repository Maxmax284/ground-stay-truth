import { describe, expect, it } from "vitest";
import {
  linkPaymentKey,
  planCheckoutPending,
  planSettlement,
  sessionPaymentKey,
  settlePaidSession,
  trackCheckoutSession,
  type SessionPaymentRow,
} from "../../../supabase/functions/_shared/sessionPayment";

const LINK_KEY = linkPaymentKey("link-1", 5731);
const awaiting: SessionPaymentRow = { id: "obligation", status: "pending", provider_session_id: null, idempotency_key: null };
const abandoned: SessionPaymentRow = { id: "day1", status: "pending", provider_session_id: "cs_day1", idempotency_key: LINK_KEY };

describe("retried checkout lands on the ledger", () => {
  it("records a payment made on a second session against the abandoned first attempt", () => {
    expect(planSettlement([awaiting, abandoned], "cs_day2", LINK_KEY)).toEqual({ action: "update", id: "day1" });
  });

  it("still records it when the first attempt was already expired or cancelled", () => {
    const expired = { ...abandoned, status: "cancelled" };
    expect(planSettlement([awaiting, expired], "cs_day2", LINK_KEY)).toEqual({ action: "update", id: "day1" });
  });

  it("does not double-record the same paid session", () => {
    const paid = { ...abandoned, status: "recorded", provider_session_id: "cs_day2" };
    expect(planSettlement([paid], "cs_day2", LINK_KEY)).toEqual({ action: "already_recorded", id: "day1" });
  });

  it("inserts a new row when nothing matches, never reusing the manual obligation row", () => {
    expect(planSettlement([awaiting], "cs_x", LINK_KEY)).toEqual({ action: "insert" });
  });

  it("re-points the abandoned row when the guest starts checkout again", () => {
    expect(planCheckoutPending([awaiting, abandoned], "cs_day2", LINK_KEY)).toEqual({ action: "retarget", id: "day1" });
    expect(planCheckoutPending([abandoned], "cs_day1", LINK_KEY)).toEqual({ action: "none" });
    expect(planCheckoutPending([awaiting], "cs_day1", LINK_KEY)).toEqual({ action: "insert", key: LINK_KEY });
  });

  it("uses a per-session key when the link key is already taken by a recorded payment", () => {
    const paid = { ...abandoned, status: "recorded" };
    expect(planCheckoutPending([paid], "cs_day2", LINK_KEY)).toEqual({ action: "insert", key: sessionPaymentKey("cs_day2") });
  });
});

// Minimal fake of the query builder: every chain resolves to the given result.
function fakeClient(rows: SessionPaymentRow[], writeError: { message: string; code?: string | undefined } | null) {
  const writes: Array<{ op: string; values: Record<string, unknown> }> = [];
  const chain = (result: unknown) => {
    const c: any = { eq: () => c, neq: () => c, select: () => c, single: () => c, then: (ok: any) => Promise.resolve(result).then(ok) };
    return c;
  };
  return {
    writes,
    from: () => ({
      select: () => chain({ data: rows, error: null }),
      update: (values: Record<string, unknown>) => {
        writes.push({ op: "update", values });
        return chain({ data: writeError ? null : [{ id: "day1" }], error: writeError });
      },
      insert: (values: Record<string, unknown>) => {
        writes.push({ op: "insert", values });
        return chain({ data: writeError ? null : { id: "new", payment_type: "deposit" }, error: writeError });
      },
    }),
  };
}

describe("ledger writes fail loudly", () => {
  const opts = { bookingId: "b1", sessionId: "cs_day2", transactionId: "pi_1", linkKey: LINK_KEY, insert: { amount: 5731 } };

  it("marks the abandoned row recorded with the paying session and transaction", async () => {
    const client = fakeClient([awaiting, abandoned], null);
    const res = await settlePaidSession(client, opts);
    expect(res).toMatchObject({ paymentId: "day1", outcome: "update" });
    expect(client.writes).toEqual([{ op: "update", values: expect.objectContaining({ status: "recorded", provider_session_id: "cs_day2", provider_transaction_id: "pi_1" }) }]);
  });

  it("throws when the paid session cannot be written", async () => {
    await expect(settlePaidSession(fakeClient([awaiting], { message: "duplicate key", code: "23505" }), opts)).rejects.toThrow(/insert failed/);
    await expect(settlePaidSession(fakeClient([abandoned], { message: "boom" }), opts)).rejects.toThrow(/update failed/);
  });

  it("throws when a started checkout cannot be tracked", async () => {
    await expect(
      trackCheckoutSession(fakeClient([awaiting], { message: "boom" }), { bookingId: "b1", sessionId: "cs_1", linkKey: LINK_KEY, expiresAt: "x", insert: {} }),
    ).rejects.toThrow(/insert failed/);
  });
});
