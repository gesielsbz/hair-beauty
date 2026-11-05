import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { MEDIA_BUCKET, professionalMediaUrl, type MediaKind } from "@/lib/media";
import { portfolioFileExtension } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";

// Upload button for a professional's avatar or cover. Stores the file in the
// private professional-media bucket, records it in professional_media and
// reports the stable public URL (/api/public/media/<id>) through onChange.
export function MediaUpload({ professionalId, kind, value, onChange, onBusyChange, label }: {
  professionalId: string;
  kind: MediaKind;
  value: string;
  onChange: (url: string) => void;
  onBusyChange?: (busy: boolean) => void;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusyState] = useState(false);
  const setBusy = (v: boolean) => { setBusyState(v); onBusyChange?.(v); };

  async function upload(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const ext = portfolioFileExtension(file);
      const path = `${professionalId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type });
      if (up.error) throw new Error("Não foi possível enviar a imagem.");
      const saved = await supabase.from("professional_media").upsert(
        { professional_id: professionalId, kind, storage_path: path },
        { onConflict: "professional_id,kind" },
      ).select("id").single();
      if (saved.error || !saved.data) {
        await supabase.storage.from(MEDIA_BUCKET).remove([path]);
        throw new Error("Não foi possível salvar a imagem.");
      }
      onChange(professionalMediaUrl(saved.data.id));
      toast.success("Imagem carregada. Salve o cadastro para concluir.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (!value.startsWith("/api/public/media/")) return onChange("");
    setBusy(true);
    try {
      const id = value.split("/").pop()!;
      const del = await supabase.from("professional_media").delete().eq("id", id).select("id, storage_path").single();
      if (del.error || !del.data) throw new Error("Não foi possível remover a imagem.");
      await supabase.storage.from(MEDIA_BUCKET).remove([del.data.storage_path]);
      onChange("");
      toast.success("Imagem removida. Salve o cadastro para concluir.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      {value && (
        <span className="block size-14 shrink-0 overflow-hidden rounded-md bg-muted">
          <img src={value} alt="" className="size-full object-cover" />
        </span>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={label} onChange={(e) => upload(e.target.files)} disabled={busy} />
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <LoaderCircle className="animate-spin" /> : <ImagePlus />} {busy ? "Enviando…" : value ? "Trocar imagem" : label}
      </Button>
      {value && (
        <Button type="button" variant="ghost" size="sm" onClick={remove} disabled={busy} aria-label="Remover imagem">
          <Trash2 /> Remover
        </Button>
      )}
    </div>
  );
}
