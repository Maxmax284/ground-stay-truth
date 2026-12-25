import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import BookingHistory from "@/pages/BookingHistory";

export const Route = createFileRoute("/bookings/history")({
  component: () => (
    <ProtectedRoute requiredPath="/bookings">
      <BookingHistory />
    </ProtectedRoute>
  ),
});
