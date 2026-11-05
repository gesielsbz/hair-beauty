import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PORTFOLIO_BUCKET, type PortfolioItem } from "@/lib/portfolio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function PortfolioGallery({ items, name }: { items: PortfolioItem[]; name: string }) {
  const [selected, setSelected] = useState<PortfolioItem | null>(null);
  const photos = useQuery({
    queryKey: ["portfolio-photos", items.map((i) => i.storage_path)],
    enabled: items.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(PORTFOLIO_BUCKET).createSignedUrls(items.map((i) => i.storage_path), 3600);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((i) => [i.path, i.signedUrl]));
    },
    staleTime: 30 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
  });
  return (
    <section className="mt-8 border-t px-5 pt-6" aria-label={`Portfólio de ${name}`}>
      <h2 className="font-display text-2xl">Portfólio</h2>
      {items.length === 0 ? <div className="mt-4 flex items-center gap-3 py-5 text-sm text-muted-foreground"><ImageIcon className="size-5" />Nenhum trabalho publicado ainda.</div>
        : photos.isError ? <p role="alert" className="mt-4 text-sm text-muted-foreground">Não foi possível carregar as fotos. <Button variant="link" onClick={() => photos.refetch()}>Tentar novamente</Button></p>
        : <div className="mt-4 grid grid-cols-2 gap-3">{items.map((item) => (
          <figure key={item.id} className="min-w-0">
            <Button variant="ghost" className="aspect-square h-auto w-full overflow-hidden rounded-md bg-muted p-0" aria-label={`Ampliar ${item.caption || "trabalho de " + name}`} onClick={() => setSelected(item)} disabled={!photos.data?.[item.storage_path]}>
              {photos.data?.[item.storage_path] ? <img src={photos.data[item.storage_path]} alt={item.caption || `Trabalho de ${name}`} loading="lazy" className="size-full object-cover" /> : <ImageIcon className="size-6 animate-pulse text-muted-foreground" />}
            </Button>
            {item.caption && <figcaption className="mt-2 break-words text-sm text-muted-foreground">{item.caption}</figcaption>}
          </figure>
        ))}</div>}
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle className="break-words">{selected?.caption || `Trabalho de ${name}`}</DialogTitle></DialogHeader>
          {selected && photos.data?.[selected.storage_path] && <img src={photos.data[selected.storage_path]} alt={selected.caption || `Trabalho de ${name}`} className="max-h-[70vh] w-full object-contain" />}
        </DialogContent>
      </Dialog>
    </section>
  );
}