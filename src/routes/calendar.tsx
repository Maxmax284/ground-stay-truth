import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import CalendarView from "@/pages/CalendarView";

export const Route = createFileRoute("/calendar")({
  component: () => (
    <ProtectedRoute requiredPath="/calendar">
      <CalendarView />
    </ProtectedRoute>
  ),
});
