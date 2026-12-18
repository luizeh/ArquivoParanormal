"use client";

import { useActionState } from "react";
import { createCharacterAction, type FormState } from "../actions";

export function NewCharacterButton({
  campaignId,
  players,
  label = "Criar personagem",
}: {
  campaignId: string;
  /** Lista para o mestre escolher o dono da ficha. Ausente = a ficha é do próprio usuário. */
  players?: { id: string; name: string }[];
  label?: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createCharacterAction.bind(null, campaignId), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {players && players.length > 0 && (
        <select name="ownerId" className="input w-auto py-2" aria-label="Dono da ficha" defaultValue="">
          <option value="">Para mim (mestre)</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              Para {p.name}
            </option>
          ))}
        </select>
      )}
      <button className="btn-primary" disabled={pending}>
        {pending ? "Criando..." : label}
      </button>
      {state.error && <p className="w-full text-xs text-danger">{state.error}</p>}
    </form>
  );
}
