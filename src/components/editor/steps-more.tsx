"use client";

import { useMemo } from "react";
import { ATTRIBUTE_LABELS, CATEGORY_LABELS, DEGREE_LABELS, ELEMENTS, STEPS, type StepKey } from "@/lib/rules/catalog";
import { derivedValues, resolveClass, ruleActive, skillSummary, type Issue } from "@/lib/rules/engine";
import type { Feature, Item, Ritual, Sheet } from "@/lib/rules/sheet";
import { Callout, Field, cx } from "../ui";
import { Budget, Counter, FieldIssues, Guidance, IssueList, RuleSummary, StepHeader, newEntryId, useEditor, useFieldIssues } from "./context";

// ---------------------------------------------------------------------------
// 5. Perícias
// ---------------------------------------------------------------------------

export function SkillsStep() {
  const { sheet, update, rules, enforce, notify } = useEditor();
  const active = ruleActive(rules, "skills");
  const sum = skillSummary(rules, sheet);
  const cls = resolveClass(rules, sheet);
  const name = useMemo(() => new Map(rules.skills.catalog.map((s) => [s.key, s])), [rules]);
  const grantedSet = new Set(sum.granted.map((g) => g.key));
  const groupSet = new Set(sum.groups.flatMap((g) => g.picks));
  const maxDegree = active ? rules.skills.maxDegree : 3;
  const freeIssues = useFieldIssues("freeSkills", "degrees");

  const block = (msg: string) => {
    notify(msg);
    return enforce;
  };

  const toggleFree = (k: string) => {
    const has = sheet.freeSkills.includes(k);
    if (!has && active && sum.freeUsed >= sum.freeAllowed && block(`Você já escolheu todas as ${sum.freeAllowed} perícias livres. Desmarque uma para trocar.`)) return;
    update((s) => ({ ...s, freeSkills: has ? s.freeSkills.filter((x) => x !== k) : [...s.freeSkills, k] }));
  };

  const pickGroup = (gi: number, k: string) => {
    const g = sum.groups[gi];
    update((s) => {
      const picks = [...(s.skillGroupPicks[gi] ?? [])];
      const idx = picks.indexOf(k);
      let next: string[];
      if (idx >= 0) next = picks.filter((x) => x !== k);
      else if (g.count === 1) next = [k];
      else if (active && picks.length >= g.count) {
        block(`Escolha no máximo ${g.count} nesta opção.`);
        if (enforce) return s;
        next = [...picks, k];
      } else next = [...picks, k];
      const all = [...s.skillGroupPicks];
      while (all.length <= gi) all.push([]);
      all[gi] = next;
      // Se a perícia virou escolha de grupo, ela deixa de ocupar uma escolha livre.
      return { ...s, skillGroupPicks: all, freeSkills: s.freeSkills.filter((x) => x !== k) };
    });
  };

  const setDegree = (k: string, degree: number) => {
    const current = sheet.skillDegrees[k] ?? 1;
    const extra = degree - current;
    if (active && extra > 0 && sum.upgradeUsed + extra > sum.upgradeAvailable && block(`Você tem ${sum.upgradeAvailable - sum.upgradeUsed} ponto(s) de treinamento restante(s).`)) return;
    update((s) => {
      const degrees = { ...s.skillDegrees };
      if (degree <= 1) delete degrees[k];
      else degrees[k] = degree;
      return { ...s, skillDegrees: degrees };
    });
  };

  const showDegrees = maxDegree > 1 && (!active || rules.skills.upgradePoints > 0);

  return (
    <div className="space-y-6">
      <StepHeader title="Perícias" description="Perícias treinadas recebem +5 nos testes. Origem e classe concedem algumas automaticamente." />
      <Guidance text={rules.guidance.pericias} />
      <RuleSummary
        disabled={!active}
        items={[
          rules.skills.pickSource === "custom" ? `${rules.skills.customPicks} perícias livres` : "Perícias livres definidas pela classe",
          rules.skills.addIntellect && "+1 perícia livre por ponto de INT",
          `Grau máximo na criação: ${DEGREE_LABELS[rules.skills.maxDegree as 1 | 2 | 3].name}`,
          rules.skills.upgradePoints > 0 && `${rules.skills.upgradePoints} ponto(s) de treinamento (Veterano custa 1, Expert 2)`,
          rules.skills.requireAllPicks && "Todas as escolhas devem ser feitas",
        ]}
      />

      {!cls && rules.skills.pickSource === "class" && <Callout tone="warning">Escolha uma classe para saber quantas perícias livres você pode escolher.</Callout>}

      {active && (
        <div className="grid gap-4 md:grid-cols-[1fr_auto]">
          <Budget available={sum.freeAllowed} used={sum.freeUsed} labels={["Escolhas livres", "Escolhidas", "Restantes"]} />
          {rules.skills.upgradePoints > 0 && <Counter label="Pontos de treinamento restantes" value={sum.upgradeAvailable - sum.upgradeUsed} tone={sum.upgradeUsed > sum.upgradeAvailable ? "bad" : undefined} />}
        </div>
      )}
      {sum.duplicateBonus > 0 && <p className="text-xs text-muted">Origem e classe concedem a mesma perícia: você ganhou {sum.duplicateBonus} escolha(s) livre(s) extra(s).</p>}
      <IssueList issues={freeIssues} />

      {sum.granted.length > 0 && (
        <div>
          <p className="label">Concedidas automaticamente</p>
          <div className="flex flex-wrap gap-1.5">
            {sum.granted.map((g) => (
              <span key={g.key} className="chip border-white/30 bg-surface-2 text-ink">
                {name.get(g.key)?.name ?? g.key} <span className="text-faint">· {g.source}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {sum.groups.map((g, gi) => (
        <div key={gi}>
          <p className="label">
            Escolha {g.count} entre: {g.options.map((k) => name.get(k)?.name ?? k).join(", ")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {g.options.map((k) => {
              const on = g.picks.includes(k);
              const taken = grantedSet.has(k);
              return (
                <button
                  type="button"
                  key={k}
                  disabled={taken}
                  aria-pressed={on}
                  onClick={() => pickGroup(gi, k)}
                  className={cx("chip transition-colors disabled:opacity-40", on ? "border-white/60 bg-white text-black" : "hover:border-line-strong hover:text-ink")}
                >
                  {name.get(k)?.name ?? k}
                </button>
              );
            })}
          </div>
          <FieldIssues field={`group.${gi}`} />
        </div>
      ))}

      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-left text-xs text-faint">
            <tr>
              <th className="px-4 py-2.5 font-medium">Perícia</th>
              <th className="px-2 py-2.5 font-medium">Atributo</th>
              <th className="px-2 py-2.5 font-medium">Treino</th>
              {showDegrees && <th className="px-4 py-2.5 font-medium">Grau</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rules.skills.catalog.map((s) => {
              const t = sum.trained.get(s.key);
              const locked = grantedSet.has(s.key) || groupSet.has(s.key);
              const free = sheet.freeSkills.includes(s.key) && !locked;
              const bonus = t ? DEGREE_LABELS[t.degree as 1 | 2 | 3].bonus : 0;
              return (
                <tr key={s.key} className={cx("transition-colors", t ? "bg-white/[0.03]" : "hover:bg-white/[0.02]")}>
                  <td className="px-4 py-2">
                    <label className={cx("flex items-center gap-2.5", locked ? "cursor-default" : "cursor-pointer")}>
                      <input type="checkbox" className="size-4 accent-white" checked={!!t} disabled={locked} onChange={() => toggleFree(s.key)} />
                      <span className={cx(t ? "font-medium" : "text-muted")}>{s.name}</span>
                      {locked && <span className="text-[0.65rem] text-faint">{t?.source}</span>}
                      {free && <span className="text-[0.65rem] text-faint">livre</span>}
                    </label>
                  </td>
                  <td className="px-2 py-2 text-xs text-faint">{ATTRIBUTE_LABELS[s.attr].short}</td>
                  <td className="px-2 py-2 text-xs tabular-nums">{t ? `+${bonus}` : "—"}</td>
                  {showDegrees && (
                    <td className="px-4 py-2">
                      {t && (
                        <select className="input w-32 py-1 text-xs" value={t.degree} onChange={(e) => setDegree(s.key, Number(e.target.value))} aria-label={`Grau de ${s.name}`}>
                          {([1, 2, 3] as const).filter((d) => d <= maxDegree || d === t.degree).map((d) => (
                            <option key={d} value={d}>
                              {DEGREE_LABELS[d].name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Habilidades, poderes e rituais
// ---------------------------------------------------------------------------

type ListKey = "abilities" | "powers" | "rituals";

function EntryList<T extends Feature>({
  title,
  hint,
  listKey,
  max,
  make,
  extra,
}: {
  title: string;
  hint: string;
  listKey: ListKey;
  max: number | null;
  make: () => T;
  extra?: (item: T, set: (patch: Partial<T>) => void) => React.ReactNode;
}) {
  const { sheet, update, enforce, notify } = useEditor();
  const items = sheet[listKey] as unknown as T[];
  const setList = (fn: (list: T[]) => T[]) => update((s) => ({ ...s, [listKey]: fn(s[listKey] as unknown as T[]) }) as Sheet);
  const issues = useFieldIssues(listKey);
  const over = max !== null && items.length >= max;

  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="font-display font-semibold">
            {title} {max !== null && <span className={cx("ml-1 text-xs", items.length > max ? "text-danger" : "text-faint")}>{items.length}/{max}</span>}
          </p>
          <p className="text-xs text-faint">{hint}</p>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => {
            if (over) {
              notify(`O limite desta campanha é ${max}.`);
              if (enforce) return;
            }
            setList((l) => [...l, make()]);
          }}
        >
          + Adicionar
        </button>
      </div>
      <IssueList issues={issues.filter((i) => i.field === listKey)} className="mb-3" />
      <div className="space-y-3">
        {items.map((item, idx) => {
          const set = (patch: Partial<T>) => setList((l) => l.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
          return (
            <div key={item.id} className="rounded-xl border border-line bg-bg-soft p-3 animate-fade-in">
              <div className="flex gap-2">
                <input className="input" placeholder="Nome" maxLength={120} value={item.name} onChange={(e) => set({ name: e.target.value } as Partial<T>)} aria-label="Nome" />
                <button type="button" className="btn-ghost btn-sm shrink-0 text-danger hover:text-danger" onClick={() => setList((l) => l.filter((_, i) => i !== idx))} aria-label="Remover">
                  Remover
                </button>
              </div>
              {extra && <div className="mt-2">{extra(item, set)}</div>}
              <textarea className="input mt-2 min-h-16 text-xs" placeholder="Descrição / efeito" maxLength={4000} value={item.description} onChange={(e) => set({ description: e.target.value } as Partial<T>)} aria-label="Descrição" />
              <FieldIssues field={`ritual.${item.id}`} />
            </div>
          );
        })}
        {!items.length && <p className="text-xs text-faint">Nada adicionado.</p>}
      </div>
    </div>
  );
}

export function AbilitiesStep() {
  const { rules } = useEditor();
  const active = ruleActive(rules, "abilities");
  const r = rules.abilities;
  const lim = (v: number | null) => (active ? v : null);
  const ritualClasses = r.ritualClasses.map((id) => rules.classes.list.find((c) => c.id === id)?.name ?? id);

  return (
    <div className="space-y-6">
      <StepHeader title="Habilidades, poderes e rituais" description="Registre o que o agente sabe fazer. Dê nome e descreva o efeito." />
      <Guidance text={rules.guidance.habilidades} />
      <RuleSummary
        disabled={!active}
        items={[
          r.maxAbilities !== null && `Até ${r.maxAbilities} habilidade(s)`,
          r.maxPowers !== null && `Até ${r.maxPowers} poder(es)`,
          r.maxRituals !== null && `Até ${r.maxRituals} ritual(is)`,
          `Rituais até ${r.maxRitualCircle}º círculo`,
          ritualClasses.length > 0 && `Rituais apenas para ${ritualClasses.join(", ")}`,
        ]}
      />
      <EntryList<Feature> title="Habilidades" hint="Habilidades de classe e trilha." listKey="abilities" max={lim(r.maxAbilities)} make={() => ({ id: newEntryId(), name: "", description: "" })} />
      <EntryList<Feature> title="Poderes" hint="Poder de origem e poderes paranormais." listKey="powers" max={lim(r.maxPowers)} make={() => ({ id: newEntryId(), name: "", description: "" })} />
      <EntryList<Ritual>
        title="Rituais"
        hint="Elemento e círculo de cada ritual."
        listKey="rituals"
        max={lim(r.maxRituals)}
        make={() => ({ id: newEntryId(), name: "", description: "", element: "Conhecimento", circle: 1 })}
        extra={(item, set) => (
          <div className="grid grid-cols-2 gap-2">
            <select className="input py-2 text-xs" value={item.element} onChange={(e) => set({ element: e.target.value as Ritual["element"] })} aria-label="Elemento">
              {ELEMENTS.map((el) => (
                <option key={el}>{el}</option>
              ))}
            </select>
            <select className="input py-2 text-xs" value={item.circle} onChange={(e) => set({ circle: Number(e.target.value) })} aria-label="Círculo">
              {[1, 2, 3, 4].map((c) => (
                <option key={c} value={c}>
                  {c}º círculo
                </option>
              ))}
            </select>
          </div>
        )}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Inventário
// ---------------------------------------------------------------------------

export function InventoryStep() {
  const { sheet, update, rules, enforce, notify } = useEditor();
  const active = ruleActive(rules, "inventory");
  const d = derivedValues(rules, sheet);
  const r = rules.inventory;
  const issues = useFieldIssues("inventory");
  const setItems = (fn: (l: Item[]) => Item[]) => update((s) => ({ ...s, inventory: fn(s.inventory) }));

  const add = () => {
    if (active && r.maxItems !== null && sheet.inventory.length >= r.maxItems) {
      notify(`São permitidos no máximo ${r.maxItems} itens na criação.`);
      if (enforce) return;
    }
    setItems((l) => [...l, { id: newEntryId(), name: "", description: "", category: 0, slots: 1, quantity: 1 }]);
  };

  return (
    <div className="space-y-6">
      <StepHeader title="Inventário" description="Equipamentos, armas e itens que o agente carrega." />
      <Guidance text={rules.guidance.inventario} />
      <RuleSummary
        disabled={!active}
        items={[
          `Carga: ${r.slotsBase ? `${r.slotsBase} + ` : ""}${r.slotsPerStrength} × FOR (mínimo ${r.slotsMin})`,
          `Categoria máxima: ${CATEGORY_LABELS[r.maxCategory]}`,
          r.maxItems !== null && `Até ${r.maxItems} itens`,
        ]}
      />
      <Budget available={d.slots} used={d.slotsUsed} labels={["Carga máxima", "Espaços ocupados", "Espaços livres"]} />
      <IssueList issues={issues} />

      <div className="space-y-3">
        {sheet.inventory.map((item, idx) => {
          const set = (patch: Partial<Item>) => setItems((l) => l.map((x, i) => (i === idx ? { ...x, ...patch } : x)));
          return (
            <div key={item.id} className="card p-4 animate-fade-in">
              <div className="grid gap-2 sm:grid-cols-[1fr_7rem_6rem_6rem_auto]">
                <input className="input" placeholder="Nome do item" maxLength={120} value={item.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nome do item" />
                <select className="input" value={item.category} onChange={(e) => set({ category: Number(e.target.value) })} aria-label="Categoria">
                  {CATEGORY_LABELS.map((c, i) => (
                    <option key={c} value={i}>
                      Cat. {c}
                    </option>
                  ))}
                </select>
                <input className="input" type="number" min={0} max={20} step={0.5} value={item.slots} onChange={(e) => set({ slots: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} aria-label="Espaços" title="Espaços" />
                <input className="input" type="number" min={1} max={999} value={item.quantity} onChange={(e) => set({ quantity: Math.max(1, Math.min(999, Math.floor(Number(e.target.value) || 1))) })} aria-label="Quantidade" title="Quantidade" />
                <button type="button" className="btn-ghost btn-sm text-danger hover:text-danger" onClick={() => setItems((l) => l.filter((_, i) => i !== idx))}>
                  Remover
                </button>
              </div>
              <textarea className="input mt-2 min-h-14 text-xs" placeholder="Descrição" maxLength={4000} value={item.description} onChange={(e) => set({ description: e.target.value })} aria-label="Descrição do item" />
              <FieldIssues field={`item.${item.id}`} />
            </div>
          );
        })}
        <div className="flex items-center justify-between">
          <p className="text-xs text-faint">Espaços × quantidade = carga ocupada.</p>
          <button type="button" className="btn-secondary btn-sm" onClick={add}>
            + Adicionar item
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Toques finais
// ---------------------------------------------------------------------------

export function DetailsStep() {
  const { sheet, update, rules } = useEditor();
  const req = ruleActive(rules, "requiredFields") ? rules.requiredFields : null;
  const restrictionsActive = ruleActive(rules, "restrictions");
  const text = (k: "appearance" | "personality" | "history" | "objective") => (e: React.ChangeEvent<HTMLTextAreaElement>) =>
    update((s) => ({ ...s, identity: { ...s.identity, [k]: e.target.value } }));
  const star = (on?: boolean) => (on ? " *" : "");

  return (
    <div className="space-y-6">
      <StepHeader title="Toques finais" description="Dê vida ao personagem: aparência, personalidade, passado e motivação." />
      <Guidance text={rules.guidance.detalhes} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={`Aparência${star(req?.appearance)}`} htmlFor="appearance" hint="Gênero, descrição física, roupas, marcas...">
          <textarea id="appearance" className="input" maxLength={6000} value={sheet.identity.appearance} onChange={text("appearance")} />
          <FieldIssues field="identity.appearance" />
        </Field>
        <Field label={`Personalidade${star(req?.personality)}`} htmlFor="personality" hint="Traços marcantes, opiniões, ideais...">
          <textarea id="personality" className="input" maxLength={6000} value={sheet.identity.personality} onChange={text("personality")} />
          <FieldIssues field="identity.personality" />
        </Field>
      </div>
      <Field label={`História${star(req?.history)}`} htmlFor="history" hint="Infância, família, contato com o paranormal, eventos marcantes...">
        <textarea id="history" className="input min-h-48" maxLength={30000} value={sheet.identity.history} onChange={text("history")} />
        <FieldIssues field="identity.history" />
      </Field>
      <Field label={`Objetivo${star(req?.objective)}`} htmlFor="objective" hint="Por que ele faz parte da Ordem? Por que luta contra o Outro Lado?">
        <textarea id="objective" className="input" maxLength={6000} value={sheet.identity.objective} onChange={text("objective")} />
        <FieldIssues field="identity.objective" />
      </Field>

      {rules.requiredFields.customFields.length > 0 && (
        <div className="card space-y-4 p-5">
          <p className="font-display font-semibold">Perguntas do mestre</p>
          {rules.requiredFields.customFields.map((f) => (
            <Field key={f.id} label={`${f.label}${star(!!req && f.required)}`} htmlFor={`cf-${f.id}`} hint={f.help || undefined}>
              {f.multiline ? (
                <textarea
                  id={`cf-${f.id}`}
                  className="input"
                  maxLength={6000}
                  value={sheet.customAnswers[f.id] ?? ""}
                  onChange={(e) => update((s) => ({ ...s, customAnswers: { ...s.customAnswers, [f.id]: e.target.value } }))}
                />
              ) : (
                <input
                  id={`cf-${f.id}`}
                  className="input"
                  maxLength={6000}
                  value={sheet.customAnswers[f.id] ?? ""}
                  onChange={(e) => update((s) => ({ ...s, customAnswers: { ...s.customAnswers, [f.id]: e.target.value } }))}
                />
              )}
              <FieldIssues field={`custom.${f.id}`} />
            </Field>
          ))}
        </div>
      )}

      <Field label="Anotações" htmlFor="notes" hint="Anotações pessoais. Alterar só as anotações não reabre a aprovação da ficha.">
        <textarea id="notes" className="input" maxLength={30000} value={sheet.notes} onChange={(e) => update((s) => ({ ...s, notes: e.target.value }))} />
      </Field>

      {rules.restrictions.items.length > 0 && (
        <div className="card space-y-3 p-5">
          <p className="font-display font-semibold">Restrições da campanha</p>
          <p className="text-xs text-faint">{restrictionsActive ? "Confirme que leu e concorda com cada restrição." : "Restrições informativas definidas pelo mestre."}</p>
          {rules.restrictions.items.map((r) => (
            <div key={r.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-bg-soft p-3 has-[:checked]:border-success/40">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-white"
                  checked={sheet.acknowledgements.includes(r.id)}
                  onChange={(e) =>
                    update((s) => ({ ...s, acknowledgements: e.target.checked ? [...s.acknowledgements, r.id] : s.acknowledgements.filter((x) => x !== r.id) }))
                  }
                />
                <span className="prose-text text-sm">{r.text}</span>
              </label>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. Revisão
// ---------------------------------------------------------------------------

export function ReviewStep({ goTo, canSubmit, submitLabel, onSubmit, submitting, statusNote }: { goTo: (s: StepKey) => void; canSubmit: boolean; submitLabel: string; onSubmit: () => void; submitting: boolean; statusNote?: React.ReactNode }) {
  const { issues, rules } = useEditor();
  const byStep = STEPS.filter((s) => s.key !== "revisao").map((s) => ({ ...s, issues: issues.filter((i) => i.step === s.key) }));
  const total = issues.length;

  return (
    <div className="space-y-6">
      <StepHeader title="Revisão" description="Confira as pendências antes de enviar a ficha para o mestre." />
      {!rules.validationEnabled && <Callout tone="info">O mestre desativou a validação das regras desta campanha. Apenas verificações técnicas são aplicadas.</Callout>}
      {statusNote}
      {total === 0 ? (
        <Callout tone="success" title="Tudo certo!">
          A ficha atende a todas as regras configuradas pelo mestre.
        </Callout>
      ) : (
        <Callout tone="warning" title={`${total} pendência(s) encontrada(s)`}>
          Clique em uma etapa para corrigir.
        </Callout>
      )}
      <div className="space-y-2">
        {byStep.map((s) => (
          <button type="button" key={s.key} onClick={() => goTo(s.key)} className="card flex w-full items-start gap-3 p-4 text-left transition-colors hover:border-line-strong">
            <span className={cx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[0.65rem] font-bold", s.issues.length ? "bg-warning text-black" : "bg-success text-black")}>
              {s.issues.length || "✓"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{s.label}</span>
              <IssueList issues={s.issues as Issue[]} className="mt-1.5" />
            </span>
          </button>
        ))}
      </div>
      {canSubmit && (
        <div className="flex justify-end">
          <button type="button" className="btn-primary" disabled={total > 0 || submitting} onClick={onSubmit}>
            {submitting ? "Enviando..." : submitLabel}
          </button>
        </div>
      )}
    </div>
  );
}
