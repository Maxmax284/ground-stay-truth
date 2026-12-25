import { createFileRoute } from "@tanstack/react-router";
import { Navigate } from "@/lib/router-compat";

export const Route = createFileRoute("/check-in")({
  component: () => <Navigate to="/front-desk?view=checkin" replace />,
});
