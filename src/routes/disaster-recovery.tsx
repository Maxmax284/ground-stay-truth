import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import DisasterRecovery from "@/pages/DisasterRecovery";

export const Route = createFileRoute("/disaster-recovery")({
  component: () => (
    <ProtectedRoute requiredPath="/disaster-recovery">
      <DisasterRecovery />
    </ProtectedRoute>
  ),
});
