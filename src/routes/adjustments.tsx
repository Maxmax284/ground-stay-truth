import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import AdjustmentsCenter from "@/pages/AdjustmentsCenter";

export const Route = createFileRoute("/adjustments")({
  component: () => (
    <ProtectedRoute requiredPath="/adjustments">
      <AdjustmentsCenter />
    </ProtectedRoute>
  ),
});
