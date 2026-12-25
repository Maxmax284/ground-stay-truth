import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import OpsConsole from "@/pages/OpsConsole";

export const Route = createFileRoute("/ops-console")({
  component: () => (
    <ProtectedRoute requiredPath="/ops-console">
      <OpsConsole />
    </ProtectedRoute>
  ),
});
