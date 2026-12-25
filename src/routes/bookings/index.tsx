import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Bookings from "@/pages/Bookings";

export const Route = createFileRoute("/bookings/")({
  component: () => (
    <ProtectedRoute requiredPath="/bookings">
      <Bookings />
    </ProtectedRoute>
  ),
});
