import { ForegroundNotificationBanner } from "@/components/ForegroundNotificationBanner";
import { AIFocusHighlighter } from "@/components/ai/AIFocusHighlighter";
import { AIRouteFocusTracker } from "@/components/ai/AIRouteFocusTracker";
import { SpotlightLayer } from "@/components/ai/SpotlightLayer";

/**
 * Shell overlays only needed once a user is signed in.
 * Lazy-loaded from __root.tsx so public login/booking pages stay lightweight.
 */
export default function AuthenticatedShellOverlays() {
  return (
    <>
      <ForegroundNotificationBanner />
      <AIFocusHighlighter />
      <AIRouteFocusTracker />
      <SpotlightLayer />
    </>
  );
}