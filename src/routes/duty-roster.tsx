import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import DutyRoster from "@/pages/DutyRoster";

export const Route = createFileRoute("/duty-roster")({
  component: () => (
    <ProtectedRoute requiredPath="/duty-roster">
      <DutyRoster />
    </ProtectedRoute>
  ),
});
