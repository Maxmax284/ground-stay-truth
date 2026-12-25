import { createFileRoute } from "@tanstack/react-router";
import GuestPaymentLink from "@/pages/GuestPaymentLink";

export const Route = createFileRoute("/pay/$token")({
  component: GuestPaymentLink,
});
