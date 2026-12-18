import { readFileSync } from "node:fs";
import { transpileModule, ModuleKind, ScriptTarget } from "typescript";
import { describe, expect, it } from "vitest";
import * as policy from "../../../supabase/functions/_shared/depositOnly";

// Execute the real handler with synthetic storage/provider boundaries only.
// No network, credentials, live ledger writes, or Stripe calls.
const source = readFileSync("supabase/functions/guest-payment-link/index.ts", "utf8")
  .replace(/import[\s\S]*?from\s+["'][^"']+["'];/g, "");
const code = transpileModule(source, {
  compilerOptions: { module: ModuleKind.None, target: ScriptTarget.ES2022 },
}).outputText;

function fixture(options: { used?: boolean; paid?: boolean; authorized?: boolean; failedRead?: boolean; pending?: boolean } = {}) {
  const manual = { collect: "balance", payment_type: "balance", created_via: "create-payment-link", role: "manager", manual_balance: true, fee_acknowledged: true };
  const link: any = {
    id: "link", booking_id: "booking", amount: 8000, currency: "thb",
    expires_at: "2099-01-01", used_at: options.used ? "2026-12-18" : null,
    checkout_session_id: "session", used_session_id: "session",
    metadata: options.authorized === false ? { collect: "balance", payment_type: "balance" } : manual,
    bookings: { id: "booking", state: "checked_in", total_price: 10000, units: { name: "Synthetic room" } },
  };
  const payments: any[] = [{ amount: 2000, status: "recorded", payment_type: "deposit" }];
  if (options.paid || options.pending) payments.push({ amount: 8000, status: options.pending ? "pending" : "recorded", payment_type: "balance", provider_session_id: "session" });
  const client = {
    rpc: async () => ({ data: 1 }),
    from(table: string) {
      let filters: Array<(r: any) => boolean> = [];
      let patch: any;
      const result = () => {
        if (table === "payments") return { data: payments.filter(r => filters.every(f => f(r))), error: options.failedRead ? { message: "synthetic failure" } : null };
        if (table === "payment_links") {
          if (patch) Object.assign(link, patch);
          return { data: { ...link }, error: null };
        }
        if (table === "policy_settings") return { data: { value: "20" } };
        if (table === "integration_secrets") return { data: { encrypted_value: "synthetic-provider-value" } };
        return { data: [], error: null };
      };
      const query: any = {
        select: () => query,
        eq: (key: string, value: any) => { if (key !== "booking_id") filters.push(r => r[key] === value); return query; },
        in: (key: string, values: any[]) => { filters.push(r => values.includes(r[key])); return query; },
        is: () => query,
        update: (value: any) => { patch = value; return query; },
        insert: () => query,
        maybeSingle: async () => result(),
        then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject),
      };
      return query;
    },
  };
  let handler: (req: Request) => Promise<Response>;
  let checkoutCalls = 0;
  class Stripe {
    checkout = { sessions: {
      retrieve: async () => ({ payment_status: "paid", amount_total: 800000, payment_intent: "synthetic-transaction" }),
      create: async () => { checkoutCalls++; return { id: "session", url: "https://example.invalid/checkout" }; },
    } };
  }
  const bindings: Record<string, any> = {
    ...policy,
    serve: (fn: typeof handler) => { handler = fn; },
    createClient: () => client,
    Stripe,
    Deno: { env: { get: () => "synthetic" } },
    crypto: globalThis.crypto,
    corsPreflight: () => new Response(null, { status: 204 }),
    jsonResponse: (_req: any, data: any, status = 200) => new Response(JSON.stringify(data), { status }),
    validateRedirectUrl: () => null,
    getCanonicalSiteUrl: () => "https://example.invalid",
    linkPaymentKey: () => "synthetic-key",
    trackCheckoutSession: async () => undefined,
    settlePaidSession: async () => {
      payments.push({ amount: 8000, status: "recorded", payment_type: "balance", provider_session_id: "session" });
      return { outcome: "recorded" };
    },
  };
  new Function(...Object.keys(bindings), code)(...Object.values(bindings));
  return {
    payments,
    checkoutCalls: () => checkoutCalls,
    call: async (action: string) => {
      const response = await handler!(new Request("https://example.invalid", { method: "POST", body: JSON.stringify({ token: "synthetic_token_long_enough", action }) }));
      return { http: response.status, ...await response.json() };
    },
  };
}

describe("paid manual balance-link receipt", () => {
  it.each(["lookup", "checkout"])("recognizes a used link before zero-balance eligibility on %s", async action => {
    const f = fixture({ paid: true, used: true });
    expect(await f.call(action)).toMatchObject({ status: "already_paid", summary: { collect: "balance", amount: 8000 } });
    expect(f.checkoutCalls()).toBe(0);
  });
  it("recognizes the exact paid session even before used_at catches up", async () => {
    expect(await fixture({ paid: true }).call("lookup")).toMatchObject({ status: "already_paid" });
  });
  it("shows the receipt after guest-return verification then lookup", async () => {
    const f = fixture();
    expect(await f.call("verify")).toMatchObject({ status: "verified" });
    expect(await f.call("lookup")).toMatchObject({ status: "already_paid" });
  });
  it("does not turn unrelated reception payments into this link's receipt", async () => {
    const f = fixture();
    f.payments.push({ amount: 8000, status: "recorded", payment_type: "balance", provider_session_id: "other-session" });
    expect(await f.call("lookup")).toMatchObject({ status: "reception_only" });
  });
  it("does not treat a pending checkout as received", async () => {
    expect(await fixture({ pending: true }).call("lookup")).toMatchObject({ status: "ok" });
  });
  it("still blocks unauthorized unpaid balance checkout", async () => {
    const f = fixture({ authorized: false });
    expect(await f.call("checkout")).toMatchObject({ status: "reception_only", http: 410 });
    expect(f.checkoutCalls()).toBe(0);
  });
  it("fails closed if the payment evidence cannot be read", async () => {
    const f = fixture({ failedRead: true });
    expect(await f.call("checkout")).toMatchObject({ error: "payment_status_unavailable", http: 503 });
    expect(f.checkoutCalls()).toBe(0);
  });
});