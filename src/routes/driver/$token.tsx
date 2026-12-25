import { createFileRoute } from "@tanstack/react-router";
import DriverPickup from "@/pages/DriverPickup";

export const Route = createFileRoute("/driver/$token")({
  component: DriverPickup,
});
