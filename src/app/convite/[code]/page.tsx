import { redirect } from "next/navigation";
import { Callout, Logo } from "@/components/ui";
import { findByInvite, joinByInvite, roleIn } from "@/server/campaigns";
import { getCurrentUser, requireUser } from "@/server/session";

export const metadata = { title: "Convite" };

export default async function InvitePage({ params }: PageProps<"/convite/[code]">) {
  const { code } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(`/convite/${code}`)}`);
  const campaign = findByInvite(code);
  if (campaign && roleIn(user.id, campaign.id)) redirect(`/campanhas/${campaign.id}`);

  async function join() {
    "use server";
    const u = await requireUser();
    const c = joinByInvite(u.id, code);
    redirect(`/campanhas/${c.id}`);
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-md animate-fade-up">
        <Logo className="mb-10 justify-center" />
        <div className="card p-7 text-center">
          {campaign ? (
            <>
              <p className="eyebrow">Convite para campanha</p>
              <h1 className="mt-2 font-display text-2xl font-bold">{campaign.name}</h1>
              {campaign.description && <p className="mt-2 text-sm text-muted">{campaign.description}</p>}
              <form action={join} className="mt-6">
                <button className="btn-primary w-full">Entrar como jogador</button>
              </form>
              <p className="mt-3 text-xs text-faint">Conectado como {user.name}.</p>
            </>
          ) : (
            <Callout tone="danger" title="Convite inválido">
              Este link não existe mais. Peça um novo link ao mestre.
            </Callout>
          )}
        </div>
      </div>
    </main>
  );
}
