import { createFileRoute } from "@tanstack/react-router";
import EmbedWidget from "@/pages/EmbedWidget";

export const Route = createFileRoute("/embed/$type/$unitId")({
  component: EmbedWidget,
});
