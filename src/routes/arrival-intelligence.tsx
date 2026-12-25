import { createFileRoute } from "@tanstack/react-router";
import { Navigate } from "@/lib/router-compat";

export const Route = createFileRoute("/arrival-intelligence")({
  component: () => <Navigate to="/front-desk?view=arrivals" replace />,
});
