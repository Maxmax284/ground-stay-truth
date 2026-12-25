import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Reconciliation from "@/pages/Reconciliation";

export const Route = createFileRoute("/reconciliation")({
  component: () => (
    <ProtectedRoute requiredPath="/reconciliation">
      <Reconciliation />
    </ProtectedRoute>
  ),
});
