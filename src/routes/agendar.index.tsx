import { createFileRoute, Link } from "@tanstack/react-router";
import { listPublicPros } from "@/lib/public-booking.functions";

export const Route = createFileRoute("/agendar/")({
  head: () => ({
    meta: [
      { title: "Agende seu horário — escolha a profissional" },
      { name: "description", content: "Escolha a profissional e agende seu horário online em poucos passos." },
      { property: "og:title", content: "Agende seu horário online" },
      { property: "og:description", content: "Escolha a profissional e agende seu horário online em poucos passos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: () => listPublicPros(),
  component: ProList,
});

function ProList() {
  const pros = Route.useLoaderData();
  return (
    <main className="mx-auto min-h-screen max-w-lg bg-background px-5 py-10">
      <h1 className="font-display text-4xl">Agende seu horário</h1>
      <p className="mt-2 text-muted-foreground">Escolha com quem você quer ser atendida.</p>
      <ul className="mt-8 space-y-3">
        {pros.map((p) => (
          <li key={p.slug}>
            <Link to="/agendar/$slug" params={{ slug: p.slug }} className="flex items-center gap-4 rounded-xl border bg-card p-4 transition hover:border-primary">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-xl text-primary-foreground">
                {p.photo_url ? <img src={p.photo_url} alt="" className="h-full w-full object-cover" /> : p.name[0]}
              </span>
              <span className="min-w-0"><span className="block text-lg font-medium">{p.name}</span>
                {p.bio && <span className="line-clamp-1 text-sm text-muted-foreground">{p.bio}</span>}</span>
            </Link>
          </li>
        ))}
        {pros.length === 0 && <p className="text-muted-foreground">Nenhuma profissional disponível no momento.</p>}
      </ul>
    </main>
  );
}
