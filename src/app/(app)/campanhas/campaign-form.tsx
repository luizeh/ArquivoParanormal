"use client";

import { useActionState } from "react";
import { Callout, Card, Field, SectionTitle } from "@/components/ui";
import type { FormState } from "./actions";

type Values = {
  name: string;
  description: string;
  setting: string;
  story: string;
  system: string;
  general_info: string;
  settings?: { allowPlayerCreate: boolean; maxCharactersPerPlayer: number; playersSeeApprovedSheets: boolean };
};

export function CampaignForm({
  action,
  values,
  mode,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values?: Values;
  mode: "create" | "edit";
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-6">
      {state.error && <Callout tone="danger">{state.error}</Callout>}
      {state.ok && state.message && <Callout tone="success">{state.message}</Callout>}

      <Card>
        <SectionTitle hint="O essencial para identificar a campanha.">Informações básicas</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <Field label="Nome *" htmlFor="name">
            <input id="name" name="name" className="input" required minLength={2} maxLength={120} defaultValue={values?.name} />
          </Field>
          <Field label="Sistema" htmlFor="system">
            <input id="system" name="system" className="input" maxLength={80} defaultValue={values?.system ?? "Ordem Paranormal"} />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Descrição curta" htmlFor="description" hint="Aparece no card da campanha.">
            <textarea id="description" name="description" className="input min-h-20" maxLength={2000} defaultValue={values?.description} />
          </Field>
        </div>
      </Card>

      <Card>
        <SectionTitle hint="Visível para todos os participantes.">Mundo da campanha</SectionTitle>
        <div className="space-y-4">
          <Field label="Ambientação" htmlFor="setting" hint="Época, lugar e tom da campanha.">
            <textarea id="setting" name="setting" className="input" maxLength={4000} defaultValue={values?.setting} />
          </Field>
          <Field label="História e contexto" htmlFor="story">
            <textarea id="story" name="story" className="input min-h-40" maxLength={30000} defaultValue={values?.story} />
          </Field>
          <Field label="Informações gerais" htmlFor="generalInfo" hint="Combinados da mesa, horários, links úteis etc.">
            <textarea id="generalInfo" name="generalInfo" className="input" maxLength={30000} defaultValue={values?.general_info} />
          </Field>
        </div>
      </Card>

      {mode === "create" && (
        <Card>
          <SectionTitle hint="Você pode alterar tudo depois em Regras de criação.">Regras de criação iniciais</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <TemplateOption value="ordem" title="Modelo Ordem Paranormal" defaultChecked>
              Classes, trilhas, origens e perícias do livro básico, prontas para adaptar.
            </TemplateOption>
            <TemplateOption value="blank" title="Começar do zero">
              Só o catálogo de perícias. Você cadastra classes e origens da sua mesa.
            </TemplateOption>
          </div>
        </Card>
      )}

      {mode === "edit" && values?.settings && (
        <Card>
          <SectionTitle>Permissões dos jogadores</SectionTitle>
          <div className="space-y-4">
            <Toggle name="allowPlayerCreate" defaultChecked={values.settings.allowPlayerCreate} label="Jogadores podem criar fichas" />
            <div className="max-w-xs">
              <Field label="Máximo de fichas por jogador" htmlFor="max">
                <input id="max" name="maxCharactersPerPlayer" type="number" min={1} max={20} className="input" defaultValue={values.settings.maxCharactersPerPlayer} />
              </Field>
            </div>
            <Toggle
              name="playersSeeApprovedSheets"
              defaultChecked={values.settings.playersSeeApprovedSheets}
              label="Jogadores podem ver as fichas aprovadas dos colegas"
              hint="Rascunhos e fichas em análise continuam visíveis só para o dono e o mestre."
            />
          </div>
        </Card>
      )}

      <div className="flex justify-end">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Salvando..." : mode === "create" ? "Criar campanha" : "Salvar alterações"}
        </button>
      </div>
    </form>
  );
}

function TemplateOption({ value, title, children, defaultChecked }: { value: string; title: string; children: React.ReactNode; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-xl border border-line bg-bg-soft p-4 transition-colors has-[:checked]:border-white/50 has-[:checked]:bg-surface-2">
      <input type="radio" name="template" value={value} defaultChecked={defaultChecked} className="mt-1 accent-white" />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs text-muted">{children}</span>
      </span>
    </label>
  );
}

export function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="peer sr-only" />
      <span className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full border border-line-strong bg-surface-2 transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-faint after:transition-all peer-checked:border-white/60 peer-checked:bg-white/90 peer-checked:after:translate-x-4 peer-checked:after:bg-black peer-focus-visible:outline-2 peer-focus-visible:outline-white/70" />
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </span>
    </label>
  );
}
