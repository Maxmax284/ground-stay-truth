import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import GuestPortal from "@/pages/GuestPortal";

export const Route = createFileRoute("/guest")({
  component: () => (
    <ProtectedRoute guestOnly>
      <GuestPortal />
    </ProtectedRoute>
  ),
});
