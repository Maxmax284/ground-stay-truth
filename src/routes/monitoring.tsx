import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import MonitoringCenter from "@/pages/MonitoringCenter";

export const Route = createFileRoute("/monitoring")({
  component: () => (
    <ProtectedRoute requiredPath="/monitoring">
      <MonitoringCenter />
    </ProtectedRoute>
  ),
});
