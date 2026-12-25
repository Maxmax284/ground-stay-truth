import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { PaymentLinkManager } from "../PaymentLinkManager";
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ role: "manager" }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (_: string, options: { defaultValue: string }) => options.defaultValue }) }));
vi.mock("@/lib/paymentDiagnostics", () => ({ fetchPaymentDiagnostics: async () => ({ live_safe: true }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getSession: async () => ({ data: { session: { access_token: "synthetic" } } }), getUser: async () => ({ data: { user: { id: "synthetic" } } }) },
  from: () => {
    const chain: any = { select: () => chain, eq: () => chain, order: () => chain, limit: () => chain, insert: async () => ({ error: null }), maybeSingle: async () => ({ data: null, error: null }), then: (resolve: any) => resolve({ data: [], error: null }) };
    return chain;
  },
} }));
afterEach(() => vi.unstubAllGlobals());
it("selecting balance does not send until the separate fee confirmation is accepted", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ url: "https://example.invalid/synthetic", amount: 8000, currency: "thb", label: "Remaining balance", email_sent: true }) });
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><PaymentLinkManager bookingId="synthetic" /></QueryClientProvider>);
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "Remaining balance — manual exception" }));
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Generate Link (copy manually)" }));
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^Cancel$/ }));
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Generate Link (copy manually)" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm & send balance link" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
  expect(body.collect).toBe("balance");
  expect(body.fee_acknowledged).toBe(true);
  expect(body.regenerate).toBe(false);
  await screen.findByDisplayValue("https://example.invalid/synthetic");
});
