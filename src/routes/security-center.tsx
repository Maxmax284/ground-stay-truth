import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import SecurityCenter from "@/pages/SecurityCenter";

export const Route = createFileRoute("/security-center")({
  component: () => (
    <ProtectedRoute requiredPath="/security-center">
      <SecurityCenter />
    </ProtectedRoute>
  ),
});
