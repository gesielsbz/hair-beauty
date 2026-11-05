import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMe } from "@/hooks/use-me";
import { useProfessionals } from "@/lib/queries";
import { PageHeader } from "@/components/app-shell";
import { PortfolioEditor } from "@/components/portfolio-editor";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/portfolio")({
  head: () => ({ meta: [
    { title: "Portfólio — AgendaPro" },
    { name: "description", content: "Fotos dos trabalhos de cada profissional do salão." },
    { property: "og:title", content: "Portfólio — AgendaPro" },
    { property: "og:description", content: "Fotos dos trabalhos de cada profissional do salão." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: PortfolioPage,
});
function PortfolioPage() {
  const { data: me } = useMe();
  const professionals = useProfessionals();
  const [selected, setSelected] = useState("");
  const id = me?.isAdmin ? selected || professionals.data?.[0]?.id : me?.professionalId;
  return <div>
    <PageHeader title="Portfólio" />
    {me?.isAdmin && <div className="mb-6 max-w-sm space-y-2"><Label>Profissional</Label><Select value={id ?? ""} onValueChange={setSelected}><SelectTrigger aria-label="Profissional"><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent>{professionals.data?.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}</SelectContent></Select></div>}
    {id ? <PortfolioEditor key={id} professionalId={id} /> : <p className="text-muted-foreground">Nenhum profissional vinculado.</p>}
  </div>;
}