import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/lovable/email/auth/webhook";

// Guests cannot finish sign-up without this address answering: it went missing
// once in the framework move and confirmation emails silently stopped.
const KEY = "synthetic-test-key";
const LINK = "https://example.test/verify?token=abc";

type Post = (ctx: { request: Request }) => Promise<Response>;
const post = (
  Route.options as unknown as { server: { handlers: { POST: Post } } }
).server.handlers.POST;

function signedRequest(type: string, key = KEY) {
  const body = JSON.stringify({
    version: "1",
    type: "auth",
    run_id: "run-1",
    data: { action_type: type, email: "guest@example.test", url: LINK, token: "123456" },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", key).update(`${ts}.${body}`).digest("hex");
  return new Request("https://example.test/lovable/email/auth/webhook", {
    method: "POST",
    headers: { "x-lovable-timestamp": ts, "x-lovable-signature": `sha256=${sig}` },
    body,
  });
}

describe("account email webhook", () => {
  const sends = vi.fn();
  beforeEach(() => {
    vi.stubEnv("LOVABLE_API_KEY", KEY);
    vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      // The SDK first asks where to upload; only the call with a recipient is a send.
      if (body.to) sends(body);
      return Response.json({ success: true, message_id: "m1" });
    });
  });
  afterEach(() => {
    sends.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each(["signup", "recovery", "magiclink", "invite"])("sends the %s email with its link", async (type) => {
    const res = await post({ request: signedRequest(type) });
    expect(res.status).toBe(200);
    expect(sends).toHaveBeenCalledTimes(1);
    const mail = sends.mock.calls[0]?.[0];
    expect(mail.to).toBe("guest@example.test");
    expect(mail.html).toContain(LINK);
  });

  it("refuses a request signed with the wrong key and sends nothing", async () => {
    const res = await post({ request: signedRequest("signup", "wrong") });
    expect(res.status).toBe(401);
    expect(sends).not.toHaveBeenCalled();
  });
});
