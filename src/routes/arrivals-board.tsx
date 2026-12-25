import { createFileRoute } from "@tanstack/react-router";
import { RedirectToFrontDesk } from "@/components/front-desk/FrontDeskSwitcher";

export const Route = createFileRoute("/arrivals-board")({
  component: () => <RedirectToFrontDesk view="arrivals" />,
});
