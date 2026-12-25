import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { useModifyStay } from "../useStayModifications";
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { access_token: "synthetic-test-session" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
afterEach(() => vi.unstubAllGlobals());
it("Modify Stay never requests payment even if a legacy caller asks to send", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ status: 200, json: async () => ({ ok: true, new_total: 11200 }) });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { result } = renderHook(() => useModifyStay(), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  await act(async () => {
    await result.current.mutateAsync({ action: "commit", bookingId: "synthetic-booking", segments: [{ key: "leg", unit_id: "synthetic-room", starts_on: "2026-12-01", ends_on: "2026-12-03" }], requestPayment: true });
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body).request_payment).toBe(false);
  await waitFor(() => expect(result.current.data?.new_total).toBe(11200));
});
