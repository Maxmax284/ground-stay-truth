import { createFileRoute } from "@tanstack/react-router";
import { Navigate } from "@/lib/router-compat";

export const Route = createFileRoute("/guest-preview")({
  component: () => <Navigate to="/guest?preview=true" replace />,
});
