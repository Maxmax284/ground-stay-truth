import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import FrontDesk from "@/pages/FrontDesk";

export const Route = createFileRoute("/front-desk")({
  component: () => (
    <ProtectedRoute requiredPath="/front-desk">
      <FrontDesk />
    </ProtectedRoute>
  ),
});
