import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Simulation from "@/pages/Simulation";

export const Route = createFileRoute("/simulation")({
  component: () => (
    <ProtectedRoute requiredPath="/simulation">
      <Simulation />
    </ProtectedRoute>
  ),
});
