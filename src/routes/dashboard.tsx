import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Index from "@/pages/Index";

export const Route = createFileRoute("/dashboard")({
  component: () => (
    <ProtectedRoute requiredPath="/dashboard">
      <Index />
    </ProtectedRoute>
  ),
});
