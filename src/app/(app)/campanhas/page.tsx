import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { listCampaignsForUser } from "@/server/campaigns";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Campanhas" };

export default async function CampaignsPage() {
  const user = await requireUser();
  const campaigns = listCampaignsForUser(user.id);

  return (
    <>
      <PageHeader
        eyebrow={`Olá, ${user.name}`}
        title="Suas campanhas"
        description="Campanhas que você mestra ou das quais participa como jogador."
        actions={
          <div className="flex gap-2">
            <Link href="/campanhas/importar" className="btn-secondary">
              Importar do C.R.I.S.
            </Link>
            <Link href="/campanhas/nova" className="btn-primary">
              Nova campanha
            </Link>
          </div>
        }
      />
      {campaigns.length === 0 ? (
        <EmptyState
          title="Nenhuma campanha ainda"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/campanhas/nova" className="btn-primary">
                Criar a primeira campanha
              </Link>
              <Link href="/campanhas/importar" className="btn-secondary">
                Importar do C.R.I.S.
              </Link>
            </div>
          }
        >
          Crie uma campanha para configurar as regras de criação e convidar jogadores. Se você é jogador, peça ao mestre o link de convite.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {campaigns.map((c, i) => (
            <Link
              key={c.id}
              href={`/campanhas/${c.id}`}
              className="card group overflow-hidden transition-all duration-300 ease-[var(--ease-out-soft)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-glow)] animate-fade-up"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="relative h-36 overflow-hidden border-b border-line bg-surface-2">
                {c.cover_upload_id ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/arquivos/${c.cover_upload_id}`} alt="" className="size-full object-cover opacity-80 transition-transform duration-500 group-hover:scale-[1.03]" />
                ) : (
                  <div className="size-full bg-[radial-gradient(circle_at_30%_20%,#ffffff14,transparent_60%)]" />
                )}
                <span className={`chip absolute top-3 left-3 bg-black/60 backdrop-blur ${c.role === "master" ? "border-white/30 text-ink" : ""}`}>
                  {c.role === "master" ? "Mestre" : "Jogador"}
                </span>
              </div>
              <div className="p-5">
                <p className="eyebrow">{c.system}</p>
                <h2 className="mt-1 font-display text-lg font-semibold leading-snug">{c.name}</h2>
                {c.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{c.description}</p>}
                <div className="mt-4 flex gap-4 text-xs text-faint">
                  <span>Mestre: {c.master_name}</span>
                  <span>{c.players} jogador(es)</span>
                  <span>{c.characters} ficha(s)</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
