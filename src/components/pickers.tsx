import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProfessionals } from "@/lib/queries";

export function ProfessionalSelect({ value, onChange, allowAll, serviceId, id }: { value: string; onChange: (v: string) => void; allowAll?: boolean; serviceId?: string; id?: string }) {
  const { data } = useProfessionals();
  const list = (data ?? []).filter((p) => p.active && (!serviceId || p.professional_services.some((s) => s.service_id === serviceId)));
  return (
    <Select value={value || (allowAll ? "all" : "")} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger id={id} className="w-full min-w-44 md:w-auto" aria-label="Profissional"><SelectValue placeholder="Profissional" /></SelectTrigger>
      <SelectContent>
        {allowAll && <SelectItem value="all">Todos os profissionais</SelectItem>}
        {list.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
