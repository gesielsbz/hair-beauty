import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AgendaPro Hair & Beauty — Painel do salão" },
      { name: "description", content: "Gerencie agenda, clientes, serviços e atendimento por WhatsApp do seu salão." },
      { property: "og:title", content: "AgendaPro Hair & Beauty" },
      { property: "og:description", content: "Gerencie agenda, clientes, serviços e atendimento por WhatsApp do seu salão." },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
