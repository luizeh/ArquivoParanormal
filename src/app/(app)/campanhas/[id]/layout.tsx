import Link from "next/link";
import { notFound } from "next/navigation";
import { Tabs } from "@/components/tabs";
import { AppError } from "@/server/errors";
import { requireMember } from "@/server/campaigns";
import { pendingCountForMaster } from "@/server/characters";
import { requireUser } from "@/server/session";

export async function generateMetadata({ params }: LayoutProps<"/campanhas/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  try {
    return { title: requireMember(user.id, id).campaign.name };
  } catch {
    return { title: "Campanha" };
  }
}

export default async function CampaignLayout({ children, params }: LayoutProps<"/campanhas/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  let data;
  try {
    data = requireMember(user.id, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const { campaign, role } = data;
  const base = `/campanhas/${id}`;
  const isMaster = role === "master";
  const pending = pendingCountForMaster(user.id, id);

  const tabs = [
    { href: base, label: "Visão geral", exact: true },
    { href: `${base}/fichas`, label: isMaster ? "Fichas" : "Personagens", badge: pending },
    { href: `${base}/jogadores`, label: "Jogadores" },
    { href: `${base}/universo`, label: "Universo" },
    { href: `${base}/regras`, label: "Regras de criação" },
    ...(isMaster ? [{ href: `${base}/configuracoes`, label: "Configurações" }] : []),
  ];

  return (
    <div>
      <div className="relative -mt-2 mb-6 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface animate-fade-in">
        {campaign.cover_upload_id && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/arquivos/${campaign.cover_upload_id}`} alt="" className="absolute inset-0 size-full object-cover opacity-35" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/20" />
        <div className="relative px-5 pt-14 pb-0 sm:px-7 sm:pt-20">
          <p className="eyebrow">
            {campaign.system} · {isMaster ? "Você é o mestre" : "Você é jogador"}
          </p>
          <div className="mt-1.5 flex flex-wrap items-end justify-between gap-3">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-4xl">{campaign.name}</h1>
            <Link href={`/mesa/${id}`} className="btn-secondary btn-sm">
              Mesa de dados
            </Link>
          </div>
          {campaign.description && <p className="mt-2 max-w-2xl text-sm text-muted">{campaign.description}</p>}
          <div className="mt-6 border-t border-line">
            <Tabs items={tabs} />
          </div>
        </div>
      </div>
      <div className="animate-fade-up">{children}</div>
    </div>
  );
}
