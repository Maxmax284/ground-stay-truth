import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import OpsControlTower from "@/pages/OpsControlTower";

export const Route = createFileRoute("/ops-control-tower")({
  component: () => (
    <ProtectedRoute requiredPath="/ops-control-tower">
      <OpsControlTower />
    </ProtectedRoute>
  ),
});
