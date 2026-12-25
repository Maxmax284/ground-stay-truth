import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Pricing from "@/pages/Pricing";

export const Route = createFileRoute("/pricing")({
  component: () => (
    <ProtectedRoute requiredPath="/pricing">
      <Pricing />
    </ProtectedRoute>
  ),
});
