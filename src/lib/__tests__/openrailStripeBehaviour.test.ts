/**
 * OpenRail Slice 2 — Stripe behaviour tests.
 *
 * Unlike the Slice 1 source pins, these RUN the production settlement code
 * (`_shared/sessionPayment.ts`, the module the payment listener, checkout
 * start and the return page all call) against an in-memory ledger that
 * enforces the same rules as the real table: filters are applied, and the
 * unique key on `idempotency_key` rejects duplicates with code 23505.
 *
 * Synthetic data only. No provider call, no database, no guest data.
 * Not covered here: the listener's own request handling (signature check,
 * event log, booking confirmation) and the refund function, which cannot be
 * imported without changing production code. Those stay source-pinned in
 * `openrailStripeBaseline.test.ts`.
 */
import { describe, expect, it } from "vitest";
import {
  linkPaymentKey,
  sessionPaymentKey,
  settlePaidSession,
  trackCheckoutSession,
} from "../../../supabase/functions/_shared/sessionPayment";

type Row = Record<string, any>;
type Fail = { op: "select" | "update" | "insert"; message: string; code?: string | undefined };

/** In-memory `payments` table with real filter and unique-key behaviour. */
function ledger(seed: Row[] = []) {
  const rows: Row[] = seed.map((r) => ({ ...r }));
  const tables: string[] = [];
  const failures: Fail[] = [];
  let nextId = 1;

  const takeFailure = (op: Fail["op"]) => {
    const i = failures.findIndex((f) => f.op === op);
    return i === -1 ? null : failures.splice(i, 1)[0];
  };

  const query = (op: Fail["op"], values?: Row) => {
    const filters: Array<(r: Row) => boolean> = [];
    let returning = false;
    let single = false;
    const run = () => {
      const fail = takeFailure(op);
      if (fail) return { data: null, error: { message: fail.message, code: fail.code } };
      if (op === "select") return { data: rows.filter((r) => filters.every((f) => f(r))).map((r) => ({ ...r })), error: null };
      if (op === "update") {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        hit.forEach((r) => Object.assign(r, values));
        return { data: returning ? hit.map((r) => ({ ...r })) : null, error: null };
      }
      const key = values!["idempotency_key"];
      if (key != null && rows.some((r) => r["idempotency_key"] === key)) {
        return { data: null, error: { message: "duplicate key value violates unique constraint", code: "23505" } };
      }
      const row = { provider_session_id: null, idempotency_key: null, ...values, id: `new-${nextId++}` };
      rows.push(row);
      return { data: single ? { ...row } : [{ ...row }], error: null };
    };
    const q: any = {
      eq: (col: string, v: unknown) => (filters.push((r) => r[col] === v), q),
      neq: (col: string, v: unknown) => (filters.push((r) => r[col] !== v), q),
      select: () => ((returning = true), q),
      single: () => ((single = true), q),
      then: (ok: any, bad: any) => Promise.resolve().then(run).then(ok, bad),
    };
    return q;
  };

  return {
    rows,
    tables,
    failNext: (f: Fail) => failures.push(f),
    recorded: (bookingId = "b1") => rows.filter((r) => r["booking_id"] === bookingId && r["status"] === "recorded"),
    from: (table: string) => {
      tables.push(table);
      return {
        select: () => query("select"),
        update: (values: Row) => query("update", values),
        insert: (values: Row) => query("insert", values),
      };
    },
  };
}

const KEY = linkPaymentKey("link-1", 5731);
const obligation = (): Row => ({ id: "owed", booking_id: "b1", provider: "manual", status: "pending", payment_type: "deposit", amount: 5731, provider_session_id: null, idempotency_key: null });
const attempt = (session: string, status = "pending"): Row => ({ id: `att-${session}`, booking_id: "b1", provider: "stripe", status, payment_type: "deposit", amount: 5731, provider_session_id: session, idempotency_key: KEY });
const paid = (session: string, tx = `pi_${session}`) => ({
  bookingId: "b1", sessionId: session, transactionId: tx, linkKey: KEY,
  insert: { amount: 5731, method: "card", payment_type: "deposit" },
});
const total = (rows: Row[]) => rows.reduce((s, r) => s + Number(r["amount"]), 0);

describe("a guest who abandons checkout and pays the next day is credited once", () => {
  it("the second session's payment lands on the first attempt's row", async () => {
    const db = ledger([obligation(), attempt("cs_day1")]);
    await trackCheckoutSession(db, { bookingId: "b1", sessionId: "cs_day2", linkKey: KEY, expiresAt: "t", insert: { amount: 5731 } });
    const res = await settlePaidSession(db, paid("cs_day2"));

    expect(res.outcome).toBe("update");
    expect(db.recorded()).toHaveLength(1);
    expect(db.recorded()[0]).toMatchObject({ id: "att-cs_day1", provider_session_id: "cs_day2", provider_transaction_id: "pi_cs_day2", amount: 5731 });
    expect(db.rows).toHaveLength(2);
  });

  it("the unpaid amount-owed row is never turned into a provider payment", async () => {
    const db = ledger([obligation()]);
    await settlePaidSession(db, paid("cs_1"));
    expect(db.rows.find((r) => r["id"] === "owed")).toMatchObject({ status: "pending", provider: "manual", provider_session_id: null });
    expect(db.recorded()).toHaveLength(1);
  });

  it("still credits the guest when the first attempt had already expired", async () => {
    const db = ledger([attempt("cs_day1", "cancelled")]);
    await settlePaidSession(db, paid("cs_day2"));
    expect(total(db.recorded())).toBe(5731);
  });
});

describe("duplicate and simultaneous paid notices never double-credit", () => {
  it("the same paid session delivered twice writes once", async () => {
    const db = ledger([attempt("cs_1")]);
    const first = await settlePaidSession(db, paid("cs_1"));
    const second = await settlePaidSession(db, paid("cs_1"));
    expect([first.outcome, second.outcome]).toEqual(["update", "already_recorded"]);
    expect(second.paymentId).toBe(first.paymentId);
    expect(total(db.recorded())).toBe(5731);
  });

  it("listener and return page arriving together on a tracked attempt credit once", async () => {
    const db = ledger([attempt("cs_1")]);
    const results = await Promise.all([settlePaidSession(db, paid("cs_1")), settlePaidSession(db, paid("cs_1"))]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["already_recorded", "update"]);
    expect(total(db.recorded())).toBe(5731);
  });

  it("listener and return page arriving together with no tracked attempt credit once", async () => {
    const db = ledger([obligation()]);
    const results = await Promise.all([settlePaidSession(db, paid("cs_1")), settlePaidSession(db, paid("cs_1"))]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["already_recorded", "insert"]);
    expect(results[0].paymentId).toBe(results[1].paymentId);
    expect(db.recorded()).toHaveLength(1);
  });

  it("a second, separately paid session on an already-paid link is its own payment", async () => {
    const db = ledger([{ ...attempt("cs_a"), status: "recorded" }]);
    await trackCheckoutSession(db, { bookingId: "b1", sessionId: "cs_b", linkKey: KEY, expiresAt: "t", insert: { amount: 5731, payment_type: "deposit" } });
    await settlePaidSession(db, paid("cs_b"));
    const sessions = db.recorded().map((r) => r["provider_session_id"]).sort();
    expect(sessions).toEqual(["cs_a", "cs_b"]);
    expect(db.rows.find((r) => r["provider_session_id"] === "cs_b")!["idempotency_key"]).toBe(sessionPaymentKey("cs_b"));
  });
});

describe("a ledger that cannot be written is loud and recoverable", () => {
  it("a failed write throws, credits nothing, and the redelivered notice then credits once", async () => {
    const db = ledger([attempt("cs_1")]);
    db.failNext({ op: "update", message: "connection lost" });
    await expect(settlePaidSession(db, paid("cs_1"))).rejects.toThrow(/update failed/);
    expect(db.recorded()).toHaveLength(0);

    const retry = await settlePaidSession(db, paid("cs_1"));
    expect(retry.outcome).toBe("update");
    expect(total(db.recorded())).toBe(5731);
  });

  it("an unreadable ledger throws instead of guessing", async () => {
    const db = ledger([attempt("cs_1")]);
    db.failNext({ op: "select", message: "timeout" });
    await expect(settlePaidSession(db, paid("cs_1"))).rejects.toThrow(/lookup failed/);
    expect(db.recorded()).toHaveLength(0);
  });

  it("a key collision with a different session is an error, never a silent drop", async () => {
    const taken = { ...attempt("cs_other"), booking_id: "b2", idempotency_key: sessionPaymentKey("cs_1") };
    const db = ledger([taken]);
    await expect(settlePaidSession(db, paid("cs_1"))).rejects.toThrow(/insert failed/);
    expect(db.recorded()).toHaveLength(0);
  });

  it("checkout that cannot be tracked stops before the guest is sent to pay", async () => {
    const db = ledger([]);
    db.failNext({ op: "insert", message: "boom" });
    await expect(trackCheckoutSession(db, { bookingId: "b1", sessionId: "cs_1", linkKey: KEY, expiresAt: "t", insert: {} })).rejects.toThrow(/insert failed/);
    expect(db.rows).toHaveLength(0);
  });
});

describe("boundaries of the settlement step", () => {
  it("only this booking's provider rows are considered", async () => {
    const other = { ...attempt("cs_1"), id: "other", booking_id: "b2" };
    const db = ledger([other]);
    await settlePaidSession(db, { ...paid("cs_1"), linkKey: null });
    expect(db.rows.find((r) => r["id"] === "other")!["status"]).toBe("pending");
    expect(db.recorded("b1")).toHaveLength(1);
  });

  it("a late paid notice records the money and touches nothing but the ledger", async () => {
    const db = ledger([attempt("cs_1", "cancelled")]);
    await settlePaidSession(db, paid("cs_1"));
    expect(db.recorded()).toHaveLength(1);
    expect(new Set(db.tables)).toEqual(new Set(["payments"]));
  });

  // Observation, not approval: see docs/openrail/access-audit.v1.md, finding F5.
  it("as built today, a tracked attempt keeps its expected amount whatever the notice says was paid", async () => {
    const db = ledger([attempt("cs_1")]);
    await settlePaidSession(db, { ...paid("cs_1"), insert: { amount: 1, payment_type: "deposit" } });
    expect(db.recorded()[0]!["amount"]).toBe(5731);
  });

  it("a started checkout never reopens a recorded payment", async () => {
    const db = ledger([{ ...attempt("cs_a"), status: "recorded" }]);
    await trackCheckoutSession(db, { bookingId: "b1", sessionId: "cs_a", linkKey: KEY, expiresAt: "t", insert: {} });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]!["status"]).toBe("recorded");
  });
});
