import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("business_settings").select("*").limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

export const useProfessionals = () =>
  useQuery({
    queryKey: ["professionals"],
    queryFn: async () => {
      const { data, error } = await supabase.from("professionals").select("*, professional_services(service_id)").order("full_name");
      if (error) throw error;
      return data;
    },
  });

export const useServices = () =>
  useQuery({
    queryKey: ["services"],
    queryFn: async () => {
      const { data, error } = await supabase.from("services").select("*, professional_services(professional_id)").order("name");
      if (error) throw error;
      return data;
    },
  });

export const useAppointments = (fromIso: string, toIso: string, professionalId?: string) =>
  useQuery({
    queryKey: ["appointments", fromIso, toIso, professionalId ?? "all"],
    queryFn: async () => {
      let q = supabase
        .from("appointments")
        .select("*, services(name, duration_minutes, price_cents), professionals(full_name)")
        .gte("start_at", fromIso).lt("start_at", toIso).order("start_at");
      if (professionalId) q = q.eq("professional_id", professionalId);
      const { data, error } = await q;
      if (error) throw error;
      if (!data.length) return [];
      const contacts = await supabase.rpc("appointment_contacts", { _ids: data.map((a) => a.id) });
      if (contacts.error) throw contacts.error;
      return data.map((a) => ({ ...a, customers: contacts.data.find((c) => c.id === a.customer_id) ?? null }));
    },
  });

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pendente", confirmed: "Confirmado", cancelled: "Cancelado", completed: "Concluído", no_show: "Faltou",
};
