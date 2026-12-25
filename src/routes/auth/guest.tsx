import { createFileRoute } from "@tanstack/react-router";
import GuestAuth from "@/pages/GuestAuth";

export const Route = createFileRoute("/auth/guest")({
  component: GuestAuth,
});
