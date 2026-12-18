"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { Callout } from "@/components/ui";
import {
  addMemberAction,
  deleteCampaignAction,
  leaveCampaignAction,
  regenerateInviteAction,
  removeMemberAction,
  type FormState,
} from "../actions";

const noopSubscribe = () => () => {};

export function InviteLink({ campaignId, code, canRegenerate }: { campaignId: string; code: string; canRegenerate: boolean }) {
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const url = `${origin}/convite/${code}`;
  return (
    <div>
      <div className="flex gap-2">
        <input readOnly value={url} className="input font-mono text-xs" onFocus={(e) => e.target.select()} aria-label="Link de convite" />
        <button
          type="button"
          className="btn-secondary shrink-0"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? "Copiado!" : "Copiar"}
        </button>
      </div>
      {canRegenerate && (
        <button
          type="button"
          className="btn-ghost btn-sm mt-2 -ml-2"
          disabled={pending}
          onClick={() => {
            if (confirm("Gerar um novo link? O link atual deixará de funcionar.")) start(() => void regenerateInviteAction(campaignId));
          }}
        >
          {pending ? "Gerando..." : "Gerar novo link"}
        </button>
      )}
    </div>
  );
}

export function AddMemberForm({ campaignId }: { campaignId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addMemberAction.bind(null, campaignId), {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex gap-2">
        <input name="email" type="email" required placeholder="email@do-jogador.com" className="input" aria-label="E-mail do jogador" />
        <button className="btn-primary shrink-0" disabled={pending}>
          {pending ? "..." : "Adicionar"}
        </button>
      </div>
      {state.error && <p className="text-xs text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs text-success">{state.message}</p>}
    </form>
  );
}

export function RemoveMemberButton({ campaignId, memberId, name }: { campaignId: string; memberId: string; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn-ghost btn-sm text-danger hover:text-danger"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Remover ${name} da campanha? As fichas dele continuam na campanha, sob seu controle.`)) return;
          start(async () => {
            const r = await removeMemberAction(campaignId, memberId);
            if (!r.ok) setError(r.error);
          });
        }}
      >
        Remover
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </>
  );
}

export function LeaveCampaignButton({ campaignId }: { campaignId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn-danger btn-sm"
      disabled={pending}
      onClick={() => {
        if (confirm("Sair da campanha? Você perderá o acesso às suas fichas daqui.")) start(() => void leaveCampaignAction(campaignId));
      }}
    >
      Sair da campanha
    </button>
  );
}

export function DeleteCampaignForm({ campaignId, name }: { campaignId: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteCampaignAction.bind(null, campaignId), {});
  return (
    <form action={action} className="space-y-3">
      <Callout tone="danger" title="Excluir campanha">
        Esta operação é permanente: apaga fichas, histórico, regras, universo e imagens. Para confirmar, digite <strong>{name}</strong>.
      </Callout>
      <div className="flex gap-2">
        <input name="confirm" className="input" placeholder={name} aria-label="Nome da campanha para confirmar" autoComplete="off" />
        <button className="btn-danger shrink-0" disabled={pending}>
          Excluir
        </button>
      </div>
      {state.error && <p className="text-xs text-danger">{state.error}</p>}
    </form>
  );
}
