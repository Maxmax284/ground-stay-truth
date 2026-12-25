import { createFileRoute } from "@tanstack/react-router";
import IslandGuide from "@/pages/IslandGuide";

export const Route = createFileRoute("/island-guide")({
  component: IslandGuide,
});
