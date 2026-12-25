import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Reports from "@/pages/Reports";

export const Route = createFileRoute("/reports")({
  component: () => (
    <ProtectedRoute requiredPath="/reports">
      <Reports />
    </ProtectedRoute>
  ),
});
