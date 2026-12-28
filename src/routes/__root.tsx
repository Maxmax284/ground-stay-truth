import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import { HelmetProvider } from "react-helmet-async";

// ported from main.tsx — i18n must be initialised before any page renders.
import "@/i18n";

import appCss from "../styles.css?url";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ForegroundNotificationBanner } from "@/components/ForegroundNotificationBanner";
import { AIFocusHighlighter } from "@/components/ai/AIFocusHighlighter";
import { AIRouteFocusTracker } from "@/components/ai/AIRouteFocusTracker";
import { SpotlightLayer } from "@/components/ai/SpotlightLayer";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AuthProvider } from "@/hooks/useAuth";
import { RolePreviewProvider } from "@/hooks/useRolePreview";
import { LanguagePreferenceSync } from "@/hooks/useLanguagePreference";
import { PropertyProvider } from "@/hooks/useProperty";
import { reportLovableError } from "@/lib/lovable-error-reporting";
import NotFound from "@/pages/NotFound";

const OG_IMAGE =
  "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/0ed4b6e2-c8f3-47e6-9434-7b89b2c41eea?Expires=1771146806&GoogleAccessId=go-api-on-aws%40gpt-engineer-390607.iam.gserviceaccount.com&Signature=LsE9DDwynK%2Bc7i83mLapF2bjMCSY4zDTUOnT4dgav0YrY6C4oHvUb6yMhlemNB%2BJzTZ7fsRU5SyS1V7tNUeB7KUIq8yZmC3hHdF9dQzAK4zNYaHyp6UHolHDJzUDBHG3lUl0YMbTYsUvE%2BShslIGV%2BRbl7660tfX0XE4fhTHn9N%2BewGv7klbonhVc0zX0MyRUqbqLUdPogyIDJbxlCksBFofxEvjhoUEpz42tAhEAE%2FhFTo8tCX2VrwIxlICqTDDRnRxDqoSG8eoJHUht8XErlqcEq2gADB%2B5uOPypdQjrYn0wLnrXMdaN8L532%2BTImd41710kmKPzHKbZfzY%2Buzmg%3D%3D";

const ORGANISATION_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://lmtcampstay.com/#organization",
      name: "LMT CampStay",
      url: "https://lmtcampstay.com",
      logo: "https://lmtcampstay.com/pwa-512x512.png",
      parentOrganization: {
        "@type": "Organization",
        name: "Lamai Muay Thai",
        url: "https://lamaimuaythai.com",
      },
      address: {
        "@type": "PostalAddress",
        addressLocality: "Koh Samui",
        addressRegion: "Surat Thani",
        addressCountry: "TH",
      },
    },
    {
      "@type": "WebSite",
      "@id": "https://lmtcampstay.com/#website",
      name: "LMT CampStay",
      url: "https://lmtcampstay.com",
      publisher: { "@id": "https://lmtcampstay.com/#organization" },
    },
  ],
});

const GOOGLE_FONTS =
  "https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=Playfair+Display:wght@400;500;600;700&family=Source+Sans+3:wght@300;400;500;600;700&display=swap";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1.0, viewport-fit=cover" },
      { title: "LMT CampStay — Lamai Muay Thai Camp Stays" },
      {
        name: "description",
        content:
          "Book official Lamai Muay Thai camp accommodation in Koh Samui. Reserve rooms, pay deposits, and get arrival coordination in one place.",
      },
      { name: "author", content: "Lamai Muay Thai" },
      { name: "theme-color", content: "#dc2626" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "LMT CampStay" },
      { property: "og:type", content: "website" },
      { property: "og:image", content: OG_IMAGE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@Lovable" },
      { name: "twitter:image", content: OG_IMAGE },
      { property: "og:title", content: "LMT CampStay — Official Lamai Muay Thai Accommodation" },
      { name: "twitter:title", content: "LMT CampStay — Official Lamai Muay Thai Accommodation" },
      {
        property: "og:description",
        content:
          "Official Lamai Muay Thai camp stay booking. Reserve accommodation, pay deposits, prepare for arrival.",
      },
      {
        name: "twitter:description",
        content:
          "Official Lamai Muay Thai camp stay booking. Reserve accommodation, pay deposits, prepare for arrival.",
      },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: GOOGLE_FONTS },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", href: "/pwa-192x192.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
    scripts: [{ type: "application/ld+json", children: ORGANISATION_JSON_LD }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFound,
  errorComponent: RootError,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * Ported from main.tsx. The worker at /sw.js only delivers staff phone alerts
 * (it caches nothing), so it stays registered exactly as before: never inside
 * the editor preview or an iframe, and never forcing a reload.
 */
function usePushWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const isInIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
    const host = window.location.hostname;
    const isPreviewHost =
      host.startsWith("id-preview--") ||
      host.startsWith("preview--") ||
      host === "lovableproject.com" ||
      host.endsWith(".lovableproject.com") ||
      host === "lovableproject-dev.com" ||
      host.endsWith(".lovableproject-dev.com") ||
      host === "beta.lovable.dev" ||
      host.endsWith(".beta.lovable.dev");
    const swKillSwitch = new URLSearchParams(window.location.search).get("sw") === "off";

    let timer: number | undefined;
    if (isPreviewHost || isInIframe || swKillSwitch || !import.meta.env.PROD) {
      void navigator.serviceWorker.getRegistrations().then((registrations) => {
        registrations.forEach((r) => void r.unregister());
      });
    } else {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
        void reg.update();
      });
      // Background update check only — never forces a reload (that would wipe
      // in-progress form state when a staff member tabs back).
      timer = window.setInterval(
        () => {
          void navigator.serviceWorker.getRegistration().then((reg) => reg?.update());
        },
        30 * 60 * 1000,
      );
    }

    // Deep-link routing when a phone alert is tapped.
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "NOTIFICATION_CLICK" && event.data.route) {
        window.location.href = event.data.route;
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, []);
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  usePushWorker();

  return (
    <ErrorBoundary>
      <HelmetProvider>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          storageKey="campstay-theme-v3"
          enableSystem={false}
        >
          <QueryClientProvider client={queryClient}>
            <TooltipProvider>
              <AuthProvider>
                <RolePreviewProvider>
                  <PropertyProvider>
                    <LanguagePreferenceSync />
                    <Toaster />
                    <Sonner />

                    <ForegroundNotificationBanner />
                    <AIFocusHighlighter />
                    <AIRouteFocusTracker />
                    <SpotlightLayer />

                    <Outlet />
                  </PropertyProvider>
                </RolePreviewProvider>
              </AuthProvider>
            </TooltipProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
}

function RootError({ error, reset }: { error: unknown; reset?: () => void }) {
  const router = useRouter();

  useEffect(() => {
    console.error(error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-semibold text-foreground">This page didn't load</h1>
        <p className="text-sm text-muted-foreground">
          Something went wrong on our side. Try again, or head back to the start.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              void router.invalidate();
              reset?.();
            }}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
