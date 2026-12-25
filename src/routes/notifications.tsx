import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import NotificationCenter from "@/pages/NotificationCenter";

export const Route = createFileRoute("/notifications")({
  component: () => (
    <ProtectedRoute requiredPath="/notifications">
      <NotificationCenter />
    </ProtectedRoute>
  ),
});
