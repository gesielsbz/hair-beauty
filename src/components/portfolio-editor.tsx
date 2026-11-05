import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, LoaderCircle, Trash2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PORTFOLIO_BUCKET, portfolioFileExtension, type PortfolioItem } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PortfolioEditor({ professionalId }: { professionalId: string }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState("");
  const items = useQuery({
    queryKey: ["portfolio-edit", professionalId],
    queryFn: async () => {
      const { data, error } = await supabase.from("professional_portfolio").select("id, storage_path, caption").eq("professional_id", professionalId).order("created_at");
      if (error) throw error;
      return data;
    },
  });
  const photos = useQuery({
    queryKey: ["portfolio-edit-photos", items.data?.map((i) => i.storage_path)],
    enabled: !!items.data?.length,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(PORTFOLIO_BUCKET).createSignedUrls((items.data ?? []).map((i) => i.storage_path), 3600);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((i) => [i.path, i.signedUrl]));
    },
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
  });
  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["portfolio-edit", professionalId] });
    await qc.invalidateQueries({ queryKey: ["portfolio-photos"] });
  }
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) portfolioFileExtension(file);
      for (const file of Array.from(files)) {
        const path = `${professionalId}/${crypto.randomUUID()}.${portfolioFileExtension(file)}`;
        const uploaded = await supabase.storage.from(PORTFOLIO_BUCKET).upload(path, file, { contentType: file.type });
        if (uploaded.error) throw new Error("Não foi possível enviar a foto.");
        const saved = await supabase.from("professional_portfolio").insert({ professional_id: professionalId, storage_path: path, caption: caption.trim() });
        if (saved.error) {
          await supabase.storage.from(PORTFOLIO_BUCKET).remove([path]);
          throw new Error("Não foi possível publicar a foto.");
        }
      }
      setCaption("");
      toast.success("Fotos publicadas no portfólio.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível enviar as fotos."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; await refresh(); }
  }
  async function remove(item: PortfolioItem) {
    if (!window.confirm("Remover esta foto do portfólio?")) return;
    setBusy(true);
    try {
      const deleted = await supabase.from("professional_portfolio").delete().eq("id", item.id).select("id");
      if (deleted.error || deleted.data?.length !== 1) throw new Error("Não foi possível remover a foto.");
      const file = await supabase.storage.from(PORTFOLIO_BUCKET).remove([item.storage_path]);
      toast.success("Foto removida do portfólio.");
      if (file.error) toast.error("A foto saiu da página, mas o arquivo não pôde ser apagado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível remover."); }
    finally { setBusy(false); await refresh(); }
  }
  return <div className="space-y-5">
    <div className="space-y-2">
      <Label htmlFor={`portfolio-caption-${professionalId}`}>Legenda (opcional)</Label>
      <Input id={`portfolio-caption-${professionalId}`} value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} disabled={busy} />
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" aria-label="Fotos do portfólio" onChange={(e) => upload(e.target.files)} disabled={busy} />
      <Button onClick={() => input.current?.click()} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <ImagePlus />} {busy ? "Enviando…" : "Adicionar fotos"}</Button>
    </div>
    {items.isLoading ? <p className="text-sm text-muted-foreground">Carregando portfólio…</p> : items.isError ? <p role="alert">Não foi possível carregar o portfólio. <Button variant="link" onClick={() => items.refetch()}>Tentar novamente</Button></p> : items.data?.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma foto publicada.</p> : null}
    {photos.isError && <p role="alert" className="text-sm text-muted-foreground">Não foi possível carregar as fotos. <Button variant="link" onClick={() => photos.refetch()}>Tentar novamente</Button></p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{(items.data ?? []).map((item) => <div key={item.id} className="min-w-0 space-y-2">
      <div className="aspect-square overflow-hidden rounded-md bg-muted">{photos.data?.[item.storage_path] && <img src={photos.data[item.storage_path]} alt={item.caption || "Trabalho do portfólio"} className="size-full object-cover" />}</div>
      <CaptionEditor item={item} disabled={busy} onSaved={refresh} />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => remove(item)}><Trash2 /> Remover</Button>
    </div>)}</div>
  </div>;
}

function CaptionEditor({ item, disabled, onSaved }: { item: PortfolioItem; disabled: boolean; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState(item.caption);
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    const { data, error } = await supabase.from("professional_portfolio").update({ caption: value.trim() }).eq("id", item.id).select("id");
    setSaving(false);
    if (error || data?.length !== 1) return toast.error("Não foi possível salvar a legenda.");
    toast.success("Legenda salva.");
    await onSaved();
  }
  return <div className="flex gap-1"><Input aria-label="Legenda da foto" value={value} maxLength={160} disabled={disabled || saving} onChange={(e) => setValue(e.target.value)} /><Button size="icon" variant="ghost" aria-label="Salvar legenda" disabled={disabled || saving || value === item.caption} onClick={save}><Save className="size-4" /></Button></div>;
}