import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import StripeSetup from "@/pages/StripeSetup";

export const Route = createFileRoute("/stripe-setup")({
  component: () => (
    <ProtectedRoute requiredPath="/settings">
      <StripeSetup />
    </ProtectedRoute>
  ),
});
