import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import IslandGuideDraft from "@/pages/IslandGuideDraft";

export const Route = createFileRoute("/island-guide-draft")({
  component: () => (
    <ProtectedRoute requiredPath="/settings">
      <IslandGuideDraft />
    </ProtectedRoute>
  ),
});
