import { createFileRoute } from "@tanstack/react-router";
import Stay from "@/pages/Stay";

export const Route = createFileRoute("/stay")({
  component: Stay,
});
