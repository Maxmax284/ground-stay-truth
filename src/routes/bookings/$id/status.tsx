import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import BookingStatus from "@/pages/BookingStatus";

export const Route = createFileRoute("/bookings/$id/status")({
  component: () => (
    <ProtectedRoute requiredPath="/bookings">
      <BookingStatus />
    </ProtectedRoute>
  ),
});
