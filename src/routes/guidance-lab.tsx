import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import GuidanceLab from "@/pages/GuidanceLab";

export const Route = createFileRoute("/guidance-lab")({
  component: () => (
    <ProtectedRoute>
      <GuidanceLab />
    </ProtectedRoute>
  ),
});
