"use client";

import { useMemo, useState } from "react";
import { ATTRIBUTES, ATTRIBUTE_LABELS, type AttributeKey } from "@/lib/rules/catalog";
import { attributeBudget, attributeStepCheck, derivedValues, ruleActive } from "@/lib/rules/engine";
import { MUNDANO_ID } from "@/lib/rules/ruleset";
import { ImageUploader } from "../image-uploader";
import { Field, Stat, cx } from "../ui";
import { Budget, FieldIssues, Guidance, IssueList, RuleSummary, StepHeader, useEditor, useFieldIssues } from "./context";

// ---------------------------------------------------------------------------
// 1. Identidade
// ---------------------------------------------------------------------------

export function IdentityStep() {
  const { sheet, update, rules, characterId, imageUploadId, setHasImage } = useEditor();
  const req = ruleActive(rules, "requiredFields") ? rules.requiredFields : null;
  const set = (k: keyof typeof sheet.identity) => (e: React.ChangeEvent<HTMLInputElement>) =>
    update((s) => ({ ...s, identity: { ...s.identity, [k]: e.target.value } }));

  return (
    <div className="space-y-6">
      <StepHeader title="Identidade" description="Quem é o seu agente. Você pode voltar e ajustar a qualquer momento." />
      <Guidance text={rules.guidance.general} title="Orientações gerais do mestre" />
      <Guidance text={rules.guidance.identidade} />
      <div className="grid gap-6 md:grid-cols-[14rem_1fr]">
        <div>
          <ImageUploader target="character" id={characterId} uploadId={imageUploadId} label={`Fotografia ou ilustração${req?.image ? " *" : ""}`} onChange={setHasImage} />
          <FieldIssues field="image" />
        </div>
        <div className="space-y-4">
          <Field label="Nome do personagem *" htmlFor="name">
            <input id="name" className="input text-base" maxLength={80} value={sheet.identity.name} onChange={set("name")} placeholder="Ex.: Ismael Saldanha" />
            <FieldIssues field="identity.name" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Idade${req?.age ? " *" : ""}`} htmlFor="age">
              <input id="age" className="input" maxLength={20} value={sheet.identity.age} onChange={set("age")} />
              <FieldIssues field="identity.age" />
            </Field>
            <Field label={`Nome do jogador${req?.playerName ? " *" : ""}`} htmlFor="player">
              <input id="player" className="input" maxLength={80} value={sheet.identity.playerName} onChange={set("playerName")} />
              <FieldIssues field="identity.playerName" />
            </Field>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Atributos e NEX
// ---------------------------------------------------------------------------

function nexOptions(min: number, max: number): number[] {
  const out: number[] = [];
  for (let v = Math.max(0, Math.ceil(min / 5) * 5); v <= Math.min(95, max); v += 5) out.push(v);
  if (max >= 99) out.push(99);
  return out.length ? out : [min];
}

export function AttributesStep() {
  const { sheet, update, rules, enforce, notify } = useEditor();
  const attrRule = ruleActive(rules, "attributes");
  const nexRule = ruleActive(rules, "nex");
  const budget = attributeBudget(rules, sheet);
  const r = rules.attributes;
  const [blocked, setBlocked] = useState<{ attr: AttributeKey; reason: string } | null>(null);
  const attrIssues = useFieldIssues("attributes");

  const step = (attr: AttributeKey, delta: 1 | -1) => {
    const check = attributeStepCheck(rules, sheet, attr, delta);
    if (!check.ok) {
      setBlocked({ attr, reason: check.reason });
      if (enforce) return notify(check.reason);
    } else setBlocked(null);
    const next = sheet.attributes[attr] + delta;
    if (next < 0 || next > 10) return;
    update((s) => ({ ...s, attributes: { ...s.attributes, [attr]: next } }));
  };

  const options = nexRule ? nexOptions(rules.nex.min, rules.nex.max) : nexOptions(0, 99);
  const d = derivedValues(rules, sheet);

  return (
    <div className="space-y-6">
      <StepHeader title="Atributos e NEX" description="Distribua os pontos entre os cinco atributos. O saldo é atualizado na hora." />
      <Guidance text={rules.guidance.atributos} />

      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="space-y-4">
          <RuleSummary
            disabled={!attrRule}
            items={[
              `Valor inicial ${r.base}`,
              `Mínimo ${r.min} · máximo ${r.max}`,
              `${r.points} pontos para distribuir`,
              r.maxReductions > 0 && `Até ${r.maxReductions} atributo(s) abaixo de ${r.base} (devolve pontos)`,
              r.requireAllSpent && "Todos os pontos devem ser usados",
            ]}
          />
          {attrRule && <Budget available={budget.available} used={budget.used} labels={["Pontos disponíveis", "Pontos utilizados", "Pontos restantes"]} />}
        </div>
        <Field label="NEX inicial" htmlFor="nex" hint={nexRule ? (rules.nex.min === rules.nex.max ? "Definido pelo mestre." : `Entre ${rules.nex.min}% e ${rules.nex.max}%.`) : undefined}>
          <select
            id="nex"
            className="input"
            value={sheet.nex}
            disabled={nexRule && options.length === 1}
            onChange={(e) => update((s) => ({ ...s, nex: Number(e.target.value) }))}
          >
            {!options.includes(sheet.nex) && <option value={sheet.nex}>{sheet.nex}% (fora do permitido)</option>}
            {options.map((v) => (
              <option key={v} value={v}>
                {v}%
              </option>
            ))}
          </select>
          <FieldIssues field="nex" />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {ATTRIBUTES.map((a) => {
          const v = sheet.attributes[a];
          const canUp = attributeStepCheck(rules, sheet, a, 1).ok;
          const canDown = attributeStepCheck(rules, sheet, a, -1).ok;
          const bad = attrIssues.some((i) => i.field === `attributes.${a}`);
          return (
            <div key={a} className={cx("card flex flex-col items-center gap-3 p-4 text-center transition-colors", bad && "border-danger/50")}>
              <div>
                <p className="font-display text-sm font-bold tracking-wider">{ATTRIBUTE_LABELS[a].short}</p>
                <p className="text-[0.7rem] text-faint">{ATTRIBUTE_LABELS[a].name}</p>
              </div>
              <p className="font-display text-4xl font-bold tabular-nums" aria-live="polite">
                {v}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label={`Diminuir ${ATTRIBUTE_LABELS[a].name}`}
                  onClick={() => step(a, -1)}
                  className={cx("btn-secondary size-9 !p-0 text-lg", !canDown && "opacity-35")}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label={`Aumentar ${ATTRIBUTE_LABELS[a].name}`}
                  onClick={() => step(a, 1)}
                  className={cx("btn-secondary size-9 !p-0 text-lg", !canUp && "opacity-35")}
                >
                  +
                </button>
              </div>
              {blocked?.attr === a && <p className="text-[0.7rem] leading-snug text-danger">{blocked.reason}</p>}
            </div>
          );
        })}
      </div>
      <IssueList issues={attrIssues.filter((i) => i.field === "attributes")} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Defesa" value={d.defense} />
        <Stat label="Carga" value={d.slots} />
        <Stat label="Nível de NEX" value={d.level} />
        <Stat label="Perícias livres (+INT)" value={rules.skills.addIntellect ? `+${sheet.attributes.int}` : "—"} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Origem
// ---------------------------------------------------------------------------

export function OriginStep() {
  const { sheet, update, rules, enforce, notify } = useEditor();
  const active = ruleActive(rules, "origins");
  const [query, setQuery] = useState("");
  const skillName = useMemo(() => new Map(rules.skills.catalog.map((s) => [s.key, s.name])), [rules]);
  const allowCustom = rules.origins.allowCustom || !active;
  const list = rules.origins.list.filter((o) => o.name.toLowerCase().includes(query.trim().toLowerCase()));
  const custom = sheet.customOrigin;

  const choose = (id: string) => update((s) => ({ ...s, originId: id, customOrigin: null }));
  const toggleCustomSkill = (k: string) => {
    if (!custom) return;
    const has = custom.skills.includes(k);
    if (!has && active && custom.skills.length >= rules.origins.customSkillCount) {
      const msg = `A origem personalizada concede no máximo ${rules.origins.customSkillCount} perícia(s).`;
      if (enforce) return notify(msg);
      notify(msg);
    }
    update((s) => ({ ...s, customOrigin: s.customOrigin && { ...s.customOrigin, skills: has ? s.customOrigin.skills.filter((x) => x !== k) : [...s.customOrigin.skills, k] } }));
  };

  return (
    <div className="space-y-6">
      <StepHeader title="Origem" description="O que o personagem fazia antes de conhecer o paranormal. A origem concede perícias treinadas." />
      <Guidance text={rules.guidance.origem} />
      <RuleSummary
        disabled={!active}
        items={[rules.origins.required && "Origem obrigatória", rules.origins.allowCustom ? `Origem personalizada permitida (${rules.origins.customSkillCount} perícias)` : "Somente origens da lista"]}
      />
      <FieldIssues field="origin" />

      {rules.origins.list.length > 8 && (
        <input className="input max-w-sm" placeholder="Buscar origem..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar origem" />
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((o) => {
          const selected = !custom && sheet.originId === o.id;
          return (
            <button
              type="button"
              key={o.id}
              onClick={() => choose(o.id)}
              aria-pressed={selected}
              className={cx(
                "card p-4 text-left transition-all duration-200 hover:border-line-strong",
                selected && "border-white/60 bg-surface-2 shadow-[var(--shadow-glow)]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-display font-semibold">{o.name}</p>
                {selected && <span className="chip border-white/40 text-ink">Escolhida</span>}
              </div>
              {o.skills.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {o.skills.map((k) => (
                    <span key={k} className="chip text-[0.65rem]">
                      {skillName.get(k) ?? k}
                    </span>
                  ))}
                </div>
              )}
              {o.description && <p className="mt-2 line-clamp-3 text-xs text-muted">{o.description}</p>}
              {o.powerName && (
                <p className="mt-2 text-xs">
                  <span className="text-faint">Poder: </span>
                  <span className="font-medium">{o.powerName}</span>
                </p>
              )}
            </button>
          );
        })}
        {!rules.origins.list.length && <p className="text-sm text-muted">O mestre ainda não cadastrou origens.</p>}
      </div>

      {(selectedOrigin(rules, sheet.originId) || custom) && <OriginDetails />}

      {allowCustom && (
        <div className="card p-5">
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-4 accent-white"
              checked={!!custom}
              onChange={(e) => update((s) => ({ ...s, customOrigin: e.target.checked ? { name: "", description: "", skills: [] } : null, originId: e.target.checked ? null : s.originId }))}
            />
            <span className="font-medium">Criar uma origem personalizada</span>
          </label>
          {custom && (
            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome da origem *" htmlFor="co-name">
                  <input id="co-name" className="input" maxLength={80} value={custom.name} onChange={(e) => update((s) => ({ ...s, customOrigin: s.customOrigin && { ...s.customOrigin, name: e.target.value } }))} />
                  <FieldIssues field="origin.name" />
                </Field>
              </div>
              <Field label="Descrição" htmlFor="co-desc">
                <textarea id="co-desc" className="input min-h-20" maxLength={4000} value={custom.description} onChange={(e) => update((s) => ({ ...s, customOrigin: s.customOrigin && { ...s.customOrigin, description: e.target.value } }))} />
              </Field>
              <div>
                <p className="label">
                  Perícias da origem{active && ` (${custom.skills.length}/${rules.origins.customSkillCount})`}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {rules.skills.catalog.map((s) => {
                    const on = custom.skills.includes(s.key);
                    return (
                      <button type="button" key={s.key} onClick={() => toggleCustomSkill(s.key)} aria-pressed={on} className={cx("chip transition-colors", on ? "border-white/60 bg-white text-black" : "hover:border-line-strong hover:text-ink")}>
                        {s.name}
                      </button>
                    );
                  })}
                </div>
                <FieldIssues field="origin.skills" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function selectedOrigin(rules: ReturnType<typeof useEditor>["rules"], id: string | null) {
  return rules.origins.list.find((o) => o.id === id);
}

function OriginDetails() {
  const { sheet, rules } = useEditor();
  const o = selectedOrigin(rules, sheet.originId);
  if (!o || sheet.customOrigin || (!o.description && !o.powerDescription)) return null;
  return (
    <div className="card space-y-3 p-5 animate-fade-in">
      <p className="eyebrow">Origem escolhida</p>
      <p className="font-display text-lg font-semibold">{o.name}</p>
      {o.description && <p className="prose-text text-sm">{o.description}</p>}
      {o.powerName && (
        <div className="rounded-xl border border-line bg-bg-soft p-4">
          <p className="text-sm font-semibold">{o.powerName}</p>
          {o.powerDescription && <p className="prose-text mt-1 text-sm text-muted">{o.powerDescription}</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Classe e trilha
// ---------------------------------------------------------------------------

export function ClassStep() {
  const { sheet, update, rules } = useEditor();
  const active = ruleActive(rules, "classes");
  const allowMundano = rules.classes.allowMundano || !active;
  const skillName = useMemo(() => new Map(rules.skills.catalog.map((s) => [s.key, s.name])), [rules]);
  const cls = rules.classes.list.find((c) => c.id === sheet.classId);
  const d = derivedValues(rules, sheet);
  const manual = rules.stats.mode === "manual";
  const trailOpen = !active || sheet.nex >= rules.classes.trailMinNex;

  const choose = (id: string) =>
    update((s) => ({ ...s, classId: id, trailId: id === s.classId ? s.trailId : null, skillGroupPicks: id === s.classId ? s.skillGroupPicks : [] }));

  const formula = (f: { base: number; perLevel: number }, attr?: string) => `${f.base}${attr ? ` + ${attr}` : ""} (+${f.perLevel}${attr ? ` + ${attr}` : ""}/nível)`;

  return (
    <div className="space-y-6">
      <StepHeader title="Classe e trilha" description="A classe define o papel do agente e seus pontos de vida, esforço e sanidade." />
      <Guidance text={rules.guidance.classe} />
      <RuleSummary
        disabled={!active}
        items={[rules.classes.required && "Classe obrigatória", rules.classes.allowMundano && "Pode começar como Mundano (sem classe)", `Trilha a partir de NEX ${rules.classes.trailMinNex}%`]}
      />
      <FieldIssues field="class" />

      <div className="grid gap-3 md:grid-cols-3">
        {rules.classes.list.map((c) => {
          const selected = sheet.classId === c.id;
          return (
            <button
              type="button"
              key={c.id}
              onClick={() => choose(c.id)}
              aria-pressed={selected}
              className={cx("card flex flex-col p-5 text-left transition-all duration-200 hover:border-line-strong", selected && "border-white/60 bg-surface-2 shadow-[var(--shadow-glow)]")}
            >
              <p className="font-display text-lg font-bold">{c.name}</p>
              {c.description && <p className="mt-1 line-clamp-4 text-xs text-muted">{c.description}</p>}
              <dl className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between gap-2"><dt className="text-faint">PV</dt><dd>{formula(c.hp, rules.stats.hpAddsVigor ? "VIG" : undefined)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-faint">PE</dt><dd>{formula(c.pe, rules.stats.peAddsPresence ? "PRE" : undefined)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-faint">SAN</dt><dd>{formula(c.san)}</dd></div>
              </dl>
              <p className="mt-3 text-xs text-muted">
                {[
                  c.fixedSkills.length && `Treina ${c.fixedSkills.map((k) => skillName.get(k) ?? k).join(", ")}`,
                  ...c.skillGroups.map((g) => `${g.count} entre ${g.options.map((k) => skillName.get(k) ?? k).join("/")}`),
                  rules.skills.pickSource === "class" && `${c.extraSkills}${rules.skills.addIntellect ? " + INT" : ""} perícias à escolha`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </button>
          );
        })}
        {allowMundano && (
          <button
            type="button"
            onClick={() => choose(MUNDANO_ID)}
            aria-pressed={sheet.classId === MUNDANO_ID}
            className={cx("card p-5 text-left transition-all hover:border-line-strong", sheet.classId === MUNDANO_ID && "border-white/60 bg-surface-2")}
          >
            <p className="font-display text-lg font-bold">Mundano</p>
            <p className="mt-1 text-xs text-muted">Começa como uma pessoa comum, sem classe.</p>
          </button>
        )}
      </div>

      {cls && cls.trails.length > 0 && (
        <div className="card p-5">
          <p className="font-display font-semibold">Trilha de {cls.name}</p>
          {!trailOpen ? (
            <p className="mt-1 text-sm text-muted">As trilhas são liberadas a partir de NEX {rules.classes.trailMinNex}%. Seu NEX atual é {sheet.nex}%.</p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {cls.trails.map((t) => (
                <label key={t.id} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-bg-soft p-3 transition-colors has-[:checked]:border-white/50 has-[:checked]:bg-surface-2">
                  <input type="radio" name="trail" className="mt-1 accent-white" checked={sheet.trailId === t.id} onChange={() => update((s) => ({ ...s, trailId: t.id }))} />
                  <span>
                    <span className="block text-sm font-medium">{t.name}</span>
                    {t.description && <span className="mt-0.5 block text-xs text-muted">{t.description}</span>}
                  </span>
                </label>
              ))}
            </div>
          )}
          <FieldIssues field="trail" />
        </div>
      )}

      <div>
        <p className="label">{manual ? "Vida, esforço e sanidade (informados por você)" : "Vida, esforço e sanidade (calculados automaticamente)"}</p>
        {manual ? (
          <div className="grid grid-cols-3 gap-3">
            {(["hp", "pe", "san"] as const).map((k) => (
              <Field key={k} label={{ hp: "Vida (PV)", pe: "Pontos de esforço (PE)", san: "Sanidade (SAN)" }[k]} htmlFor={`stat-${k}`}>
                <input
                  id={`stat-${k}`}
                  type="number"
                  min={0}
                  max={999}
                  className="input"
                  value={sheet.stats[k]}
                  onChange={(e) => update((s) => ({ ...s, stats: { ...s.stats, [k]: Math.max(0, Math.min(999, Number(e.target.value) || 0)) } }))}
                />
                <FieldIssues field={`stats.${k}`} />
              </Field>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Vida (PV)" value={d.hp ?? "—"} tone="hp" />
            <Stat label="Esforço (PE)" value={d.pe ?? "—"} tone="pe" />
            <Stat label="Sanidade (SAN)" value={d.san ?? "—"} tone="san" />
          </div>
        )}
      </div>
    </div>
  );
}
