import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import AdminBookingFlow from "@/pages/AdminBookingFlow";

export const Route = createFileRoute("/admin-booking")({
  component: () => (
    <ProtectedRoute requiredPath="/admin-booking">
      <AdminBookingFlow />
    </ProtectedRoute>
  ),
});
