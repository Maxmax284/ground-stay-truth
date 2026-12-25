import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Units from "@/pages/Units";

export const Route = createFileRoute("/units")({
  component: () => (
    <ProtectedRoute requiredPath="/units">
      <Units />
    </ProtectedRoute>
  ),
});
