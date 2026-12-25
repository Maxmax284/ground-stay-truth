import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import Embeds from "@/pages/Embeds";

export const Route = createFileRoute("/embeds")({
  component: () => (
    <ProtectedRoute requiredPath="/embeds">
      <Embeds />
    </ProtectedRoute>
  ),
});
