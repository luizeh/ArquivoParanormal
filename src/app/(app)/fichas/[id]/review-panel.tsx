"use client";

import { useActionState, useState, useTransition } from "react";
import type { Issue } from "@/lib/rules/engine";
import { Callout, cx } from "@/components/ui";
import { checkCurrentRulesAction, deleteCharacterAction, reviewCharacterAction } from "../actions";
import { transferCharacterAction, type FormState } from "../../campanhas/actions";

export function ReviewPanel({ characterId, status, changedAfterApproval }: { characterId: string; status: string; changedAfterApproval: boolean }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (status === "draft") return <p className="text-sm text-muted">O jogador ainda está preenchendo esta ficha. Você poderá revisá-la quando ela for enviada.</p>;
  const canApprove = status !== "approved" || changedAfterApproval;

  const decide = (decision: "approve" | "request_changes" | "reject") =>
    start(async () => {
      setError(null);
      const r = await reviewCharacterAction(characterId, decision, message);
      if (!r.ok) return setError(r.error);
      setMessage("");
      setDone(decision === "approve" ? "Ficha aprovada." : decision === "reject" ? "Ficha reprovada; o jogador verá o motivo." : "Pedido de correção enviado ao jogador.");
    });

  return (
    <div className="space-y-3">
      <label className="label" htmlFor="review-msg">
        Mensagem para o jogador
      </label>
      <textarea
        id="review-msg"
        className="input min-h-24"
        placeholder="Obrigatória para reprovar ou pedir alterações. Ex.: Ajuste a história do Davi..."
        value={message}
        maxLength={4000}
        onChange={(e) => setMessage(e.target.value)}
      />
      <div className="grid gap-2">
        {canApprove && (
          <button type="button" className="btn-primary" disabled={pending} onClick={() => decide("approve")}>
            Aprovar
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => decide("request_changes")}>
            Pedir alterações
          </button>
          <button type="button" className="btn-danger" disabled={pending} onClick={() => decide("reject")}>
            Reprovar
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
      {done && <p className="text-xs text-success">{done}</p>}
    </div>
  );
}

export function CheckCurrentRules({ characterId }: { characterId: string }) {
  const [result, setResult] = useState<{ version: number; issues: Issue[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <button
        type="button"
        className="btn-secondary btn-sm w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await checkCurrentRulesAction(characterId);
            if (r.ok) setResult(r.data);
            else setError(r.error);
          })
        }
      >
        {pending ? "Verificando..." : "Verificar com as regras atuais"}
      </button>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
      {result && (
        <div className="mt-3">
          {result.issues.length === 0 ? (
            <Callout tone="success">Cumpre as regras atuais (v{result.version}).</Callout>
          ) : (
            <Callout tone="warning" title={`${result.issues.length} divergência(s) com as regras v${result.version}`}>
              {result.issues.map((i) => `• ${i.message}`).join("\n")}
            </Callout>
          )}
        </div>
      )}
    </div>
  );
}

export function TransferForm({ characterId, campaignId, ownerId, players }: { characterId: string; campaignId: string; ownerId: string; players: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(transferCharacterAction.bind(null, characterId, campaignId), {});
  return (
    <form action={action} className="space-y-2">
      <label className="label" htmlFor="owner">
        Jogador vinculado
      </label>
      <div className="flex gap-2">
        <select id="owner" name="ownerId" className="input" defaultValue={ownerId}>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button className="btn-secondary shrink-0" disabled={pending}>
          Salvar
        </button>
      </div>
      {state.error && <p className="text-xs text-danger">{state.error}</p>}
      {state.ok && <p className="text-xs text-success">{state.message}</p>}
    </form>
  );
}

export function DeleteCharacterButton({ characterId, small }: { characterId: string; small?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        className={cx("btn-danger w-full", small && "btn-sm")}
        disabled={pending}
        onClick={() => {
          if (!confirm("Excluir esta ficha permanentemente? O histórico também será apagado.")) return;
          start(async () => {
            const r = await deleteCharacterAction(characterId);
            if (r && !r.ok) setError(r.error);
          });
        }}
      >
        {pending ? "Excluindo..." : "Excluir ficha"}
      </button>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
