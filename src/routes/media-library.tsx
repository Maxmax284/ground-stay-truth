import { createFileRoute } from "@tanstack/react-router";
import ProtectedRoute from "@/components/ProtectedRoute";
import MediaLibrary from "@/pages/MediaLibrary";

export const Route = createFileRoute("/media-library")({
  component: () => (
    <ProtectedRoute requiredPath="/media-library">
      <MediaLibrary />
    </ProtectedRoute>
  ),
});
