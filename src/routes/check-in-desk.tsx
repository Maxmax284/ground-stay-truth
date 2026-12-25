import { createFileRoute } from "@tanstack/react-router";
import { RedirectToFrontDesk } from "@/components/front-desk/FrontDeskSwitcher";

export const Route = createFileRoute("/check-in-desk")({
  component: () => <RedirectToFrontDesk view="checkin" />,
});
