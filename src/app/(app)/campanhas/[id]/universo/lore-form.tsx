"use client";

import { useActionState, useTransition } from "react";
import { Callout, Card, Field } from "@/components/ui";
import { deleteLoreAction, type LoreFormState } from "./actions";

const CATEGORIES: [string, string][] = [
  ["local", "Local"],
  ["organizacao", "Organização"],
  ["personagem", "Personagem importante"],
  ["evento", "Acontecimento histórico"],
  ["mundo", "Informação sobre o mundo"],
  ["nota", "Anotação geral"],
];

export function LoreForm({
  action,
  values,
  defaultCategory,
}: {
  action: (s: LoreFormState, f: FormData) => Promise<LoreFormState>;
  values?: { category: string; title: string; summary: string; content: string; visibility: string };
  defaultCategory?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction}>
      <Card className="space-y-4">
        {state.error && <Callout tone="danger">{state.error}</Callout>}
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Título *" htmlFor="title">
            <input id="title" name="title" className="input" required maxLength={160} defaultValue={values?.title} />
          </Field>
          <Field label="Categoria" htmlFor="category">
            <select id="category" name="category" className="input" defaultValue={values?.category ?? defaultCategory ?? "local"}>
              {CATEGORIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Resumo" htmlFor="summary" hint="Uma linha que aparece na listagem.">
          <input id="summary" name="summary" className="input" maxLength={500} defaultValue={values?.summary} />
        </Field>
        <Field label="Conteúdo" htmlFor="content">
          <textarea id="content" name="content" className="input min-h-64" maxLength={50000} defaultValue={values?.content} />
        </Field>
        <fieldset>
          <legend className="label">Visibilidade</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["private", "Privado", "Só você (mestre) vê."],
              ["public", "Público", "Todos os jogadores da campanha veem."],
            ].map(([v, title, desc]) => (
              <label key={v} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-bg-soft p-4 has-[:checked]:border-white/50 has-[:checked]:bg-surface-2">
                <input type="radio" name="visibility" value={v} defaultChecked={(values?.visibility ?? "private") === v} className="mt-1 accent-white" />
                <span>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="block text-xs text-muted">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end">
          <button className="btn-primary" disabled={pending}>
            {pending ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </Card>
    </form>
  );
}

export function DeleteLoreButton({ campaignId, entryId }: { campaignId: string; entryId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn-danger btn-sm"
      disabled={pending}
      onClick={() => {
        if (confirm("Excluir este registro do universo?")) start(() => void deleteLoreAction(campaignId, entryId));
      }}
    >
      Excluir
    </button>
  );
}
