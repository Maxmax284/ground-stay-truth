// Must stay first: captures password-recovery tokens from the URL before the
// backend client (imported through the route tree) consumes and strips them.
import "./lib/recoveryLink";
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  // Global React Query defaults — consistent caching across all hooks.
  // Per-hook overrides remain authoritative; this only sets the floor.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000, // 1 min — kill the request-storm-on-mount pattern
        gcTime: 5 * 60_000, // 5 min cache retention
        refetchOnWindowFocus: false, // never refetch just because the tab regained focus
        // (it wiped in-progress work / open dialogs)
        refetchOnReconnect: true, // self-heal after network blips (iOS bfcache, etc.)
        retry: 1,
      },
      mutations: { retry: 0 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
