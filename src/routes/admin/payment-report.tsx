import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import PaymentReport from "@/pages/PaymentReport";

export const Route = createFileRoute("/admin/payment-report")({
  component: () => (
    <ProtectedRoute>
      <PaymentReport />
    </ProtectedRoute>
  ),
});
