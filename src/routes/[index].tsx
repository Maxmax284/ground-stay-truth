import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import RoleRedirect from "@/components/RoleRedirect";

export const Route = createFileRoute("/index")({
  component: () => (
    <ProtectedRoute>
      <RoleRedirect />
    </ProtectedRoute>
  ),
});
