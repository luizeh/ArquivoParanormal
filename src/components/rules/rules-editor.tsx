"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ATTRIBUTE_LABELS, ATTRIBUTES, CATEGORY_LABELS, slugify, type AttributeKey } from "@/lib/rules/catalog";
import { RULE_LABELS } from "@/lib/rules/engine";
import { rulesetSchema, type ClassDef, type OriginDef, type Ruleset } from "@/lib/rules/ruleset";
import { saveRulesAction } from "@/app/(app)/campanhas/actions";
import { Callout, cx, formatDate } from "../ui";
import { Num, RuleSection, SkillPicker, Switch, Text } from "./fields";

type Version = { id: string; version: number; note: string; created_at: string; author: string; characters: number };

const SECTIONS = [
  ["geral", "Geral"],
  ["atributos", "Atributos"],
  ["nex", "NEX"],
  ["origens", "Origens"],
  ["classes", "Classes e trilhas"],
  ["status", "Vida, esforço e sanidade"],
  ["pericias", "Perícias"],
  ["habilidades", "Habilidades"],
  ["inventario", "Inventário"],
  ["campos", "Campos obrigatórios"],
  ["restricoes", "Restrições"],
  ["versoes", "Versões"],
] as const;

const uid = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 6)}`;

export function RulesEditor({ campaignId, initial, version, versions }: { campaignId: string; initial: Ruleset; version: number; versions: Version[] }) {
  const [r, setR] = useState<Ruleset>(initial);
  const [baseline, setBaseline] = useState(JSON.stringify(initial));
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string; details?: { path: string; message: string }[] } | null>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(r) !== baseline;

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** Atualiza uma seção imutavelmente. */
  const set = <K extends keyof Ruleset>(key: K, patch: Partial<Ruleset[K]>) => setR((prev) => ({ ...prev, [key]: { ...(prev[key] as object), ...patch } }));
  const guide = (key: keyof Ruleset["guidance"]) => ({ value: r.guidance[key], onChange: (v: string) => set("guidance", { [key]: v }) });
  const off = !r.validationEnabled;
  const catalog = r.skills.catalog;

  const localCheck = useMemo(() => rulesetSchema.safeParse(r), [r]);

  const save = () =>
    start(async () => {
      setResult(null);
      const res = await saveRulesAction(campaignId, r, note);
      if (!res.ok) {
        setResult({ ok: false, text: res.error, details: (res.details as { path: string; message: string }[]) ?? undefined });
        return;
      }
      setBaseline(JSON.stringify(r));
      setNote("");
      setResult({ ok: true, text: res.data.version === version ? "Nenhuma mudança: as regras continuam na mesma versão." : `Regras salvas como versão ${res.data.version}.` });
    });

  // --- Origens ---------------------------------------------------------------
  const setOrigin = (i: number, patch: Partial<OriginDef>) => set("origins", { list: r.origins.list.map((o, idx) => (idx === i ? { ...o, ...patch } : o)) });
  const addOrigin = () => set("origins", { list: [...r.origins.list, { id: uid("origem"), name: "Nova origem", description: "", skills: [], powerName: "", powerDescription: "" }] });

  // --- Classes ---------------------------------------------------------------
  const setClass = (i: number, patch: Partial<ClassDef>) => set("classes", { list: r.classes.list.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) });
  const addClass = () =>
    set("classes", {
      list: [
        ...r.classes.list,
        { id: uid("classe"), name: "Nova classe", description: "", hp: { base: 16, perLevel: 3 }, pe: { base: 3, perLevel: 3 }, san: { base: 16, perLevel: 4 }, fixedSkills: [], skillGroups: [], extraSkills: 3, trails: [] },
      ],
    });

  // --- Perícias: remover do catálogo também remove as referências -------------
  const removeSkill = (key: string) =>
    setR((prev) => ({
      ...prev,
      skills: { ...prev.skills, catalog: prev.skills.catalog.filter((s) => s.key !== key) },
      origins: { ...prev.origins, list: prev.origins.list.map((o) => ({ ...o, skills: o.skills.filter((k) => k !== key) })) },
      classes: {
        ...prev.classes,
        list: prev.classes.list.map((c) => ({
          ...c,
          fixedSkills: c.fixedSkills.filter((k) => k !== key),
          skillGroups: c.skillGroups.map((g) => ({ ...g, options: g.options.filter((k) => k !== key) })).filter((g) => g.options.length > 0).map((g) => ({ ...g, count: Math.min(g.count, g.options.length) })),
        })),
      },
    }));
  const [newSkill, setNewSkill] = useState<{ name: string; attr: AttributeKey }>({ name: "", attr: "int" });
  const addSkill = () => {
    const name = newSkill.name.trim();
    if (!name) return;
    let key = slugify(name) || uid("pericia");
    if (catalog.some((s) => s.key === key)) key = `${key}-${crypto.randomUUID().slice(0, 4)}`;
    set("skills", { catalog: [...catalog, { key, name, attr: newSkill.attr }] });
    setNewSkill({ name: "", attr: newSkill.attr });
  };

  const ruleToggles: [keyof typeof RULE_LABELS, boolean][] = [
    ["attributes", r.attributes.enabled],
    ["nex", r.nex.enabled],
    ["origins", r.origins.enabled],
    ["classes", r.classes.enabled],
    ["stats", r.stats.enabled],
    ["skills", r.skills.enabled],
    ["abilities", r.abilities.enabled],
    ["inventory", r.inventory.enabled],
    ["requiredFields", r.requiredFields.enabled],
    ["restrictions", r.restrictions.enabled],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
      <nav className="hidden lg:sticky lg:top-24 lg:block lg:self-start" aria-label="Seções das regras">
        <ul className="space-y-0.5 text-sm">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-lg px-3 py-1.5 text-muted transition-colors hover:bg-white/[0.04] hover:text-ink">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="min-w-0 space-y-6 pb-28">
        <RuleSection id="geral" title="Geral" description="Interruptor principal e orientações que aparecem no início do formulário.">
          <div className={cx("rounded-xl border p-4 transition-colors", r.validationEnabled ? "border-success/40 bg-success/[0.05]" : "border-warning/40 bg-warning/[0.05]")}>
            <Switch
              strong
              checked={r.validationEnabled}
              onChange={(v) => setR((p) => ({ ...p, validationEnabled: v }))}
              label="Validar criação de personagens"
              hint={
                r.validationEnabled
                  ? "Os formulários respeitam as regras ativas abaixo e fichas inválidas não podem ser enviadas."
                  : "As regras da campanha não bloqueiam nada. Verificações técnicas de segurança e integridade continuam valendo."
              }
            />
          </div>
          <div>
            <p className="label">Regras individuais</p>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {ruleToggles.map(([key, on]) => (
                <Switch key={key} checked={on} onChange={(v) => set(key, { enabled: v } as never)} label={RULE_LABELS[key]} />
              ))}
            </div>
          </div>
          <Text label="Orientações gerais (início do formulário)" multiline {...guide("general")} placeholder="Ex.: Personagens desta mesa vivem em 2072..." />
          <Text label="Orientação da etapa Identidade" multiline {...guide("identidade")} />
        </RuleSection>

        <RuleSection id="atributos" title="Atributos" description="Orçamento de pontos e limites de AGI, FOR, INT, PRE e VIG." enabled={r.attributes.enabled} onToggle={(v) => set("attributes", { enabled: v })} globalOff={off}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num label="Valor inicial de cada atributo" value={r.attributes.base} max={10} onChange={(v) => set("attributes", { base: v ?? 0 })} />
            <Num label="Pontos para distribuir" value={r.attributes.points} max={60} onChange={(v) => set("attributes", { points: v ?? 0 })} />
            <Num label="Atributos que podem ficar abaixo do inicial" value={r.attributes.maxReductions} max={5} onChange={(v) => set("attributes", { maxReductions: v ?? 0 })} hint="Cada ponto reduzido devolve 1 ponto." />
            <Num label="Valor mínimo" value={r.attributes.min} max={10} onChange={(v) => set("attributes", { min: v ?? 0 })} />
            <Num label="Valor máximo" value={r.attributes.max} max={10} onChange={(v) => set("attributes", { max: v ?? 0 })} />
          </div>
          <Switch checked={r.attributes.requireAllSpent} onChange={(v) => set("attributes", { requireAllSpent: v })} label="Exigir que todos os pontos sejam distribuídos antes do envio" />
          <Text label="Orientação da etapa Atributos" multiline {...guide("atributos")} placeholder="Ex.: Distribua exatamente a quantidade de pontos definida. Não ultrapasse os valores máximos." />
        </RuleSection>

        <RuleSection id="nex" title="NEX inicial" enabled={r.nex.enabled} onToggle={(v) => set("nex", { enabled: v })} globalOff={off}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num label="NEX mínimo (%)" value={r.nex.min} max={99} onChange={(v) => set("nex", { min: v ?? 0 })} />
            <Num label="NEX máximo (%)" value={r.nex.max} max={99} onChange={(v) => set("nex", { max: v ?? 0 })} hint="Use o mesmo valor para fixar o NEX." />
          </div>
        </RuleSection>

        <RuleSection id="origens" title="Origens" description="Origens disponíveis e as perícias que cada uma concede." enabled={r.origins.enabled} onToggle={(v) => set("origins", { enabled: v })} globalOff={off}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Switch checked={r.origins.required} onChange={(v) => set("origins", { required: v })} label="Origem obrigatória" />
            <Switch checked={r.origins.allowCustom} onChange={(v) => set("origins", { allowCustom: v })} label="Permitir origem personalizada" />
          </div>
          {r.origins.allowCustom && (
            <div className="max-w-xs">
              <Num label="Perícias da origem personalizada" value={r.origins.customSkillCount} max={10} onChange={(v) => set("origins", { customSkillCount: v ?? 0 })} />
            </div>
          )}
          <Text label="Orientação da etapa Origem" multiline {...guide("origem")} />
          <div className="space-y-2">
            {r.origins.list.map((o, i) => (
              <details key={o.id} className="group rounded-xl border border-line bg-bg-soft">
                <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 select-none">
                  <span className="text-sm font-medium">{o.name}</span>
                  <span className="text-xs text-faint">{o.skills.map((k) => catalog.find((s) => s.key === k)?.name ?? k).join(", ") || "sem perícias"}</span>
                </summary>
                <div className="space-y-4 border-t border-line p-4">
                  <Text label="Nome" value={o.name} max={80} onChange={(v) => setOrigin(i, { name: v })} />
                  <Text label="Descrição" multiline value={o.description} onChange={(v) => setOrigin(i, { description: v })} />
                  <SkillPicker label="Perícias concedidas" catalog={catalog} value={o.skills} onChange={(v) => setOrigin(i, { skills: v })} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Text label="Poder da origem" value={o.powerName} max={120} onChange={(v) => setOrigin(i, { powerName: v })} />
                  </div>
                  <Text label="Descrição do poder" multiline value={o.powerDescription} onChange={(v) => setOrigin(i, { powerDescription: v })} />
                  <button type="button" className="btn-danger btn-sm" onClick={() => set("origins", { list: r.origins.list.filter((_, idx) => idx !== i) })}>
                    Remover origem
                  </button>
                </div>
              </details>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={addOrigin}>
            + Adicionar origem
          </button>
        </RuleSection>

        <RuleSection id="classes" title="Classes e trilhas" description="Classes disponíveis, perícias que concedem e trilhas." enabled={r.classes.enabled} onToggle={(v) => set("classes", { enabled: v })} globalOff={off}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Switch checked={r.classes.required} onChange={(v) => set("classes", { required: v })} label="Classe obrigatória" />
            <Switch checked={r.classes.allowMundano} onChange={(v) => set("classes", { allowMundano: v })} label="Permitir começar como Mundano (sem classe)" />
          </div>
          <div className="max-w-xs">
            <Num label="NEX mínimo para escolher trilha (%)" value={r.classes.trailMinNex} max={99} onChange={(v) => set("classes", { trailMinNex: v ?? 0 })} />
          </div>
          <Text label="Orientação da etapa Classe" multiline {...guide("classe")} />
          <div className="space-y-2">
            {r.classes.list.map((c, i) => (
              <ClassEditor key={c.id} c={c} catalog={catalog} pickSource={r.skills.pickSource} onChange={(patch) => setClass(i, patch)} onRemove={() => set("classes", { list: r.classes.list.filter((_, idx) => idx !== i) })} />
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={addClass}>
            + Adicionar classe
          </button>
          {r.classes.allowMundano && (
            <div className="rounded-xl border border-line bg-bg-soft p-4">
              <p className="mb-3 text-sm font-medium">Mundano (sem classe)</p>
              <StatFormulas value={r.classes.mundano} onChange={(patch) => set("classes", { mundano: { ...r.classes.mundano, ...patch } })} />
              <div className="mt-4 max-w-xs">
                <Num label="Perícias livres" value={r.classes.mundano.extraSkills} max={40} onChange={(v) => set("classes", { mundano: { ...r.classes.mundano, extraSkills: v ?? 0 } })} />
              </div>
            </div>
          )}
        </RuleSection>

        <RuleSection id="status" title="Vida, esforço e sanidade" description="Como PV, PE e SAN são definidos." enabled={r.stats.enabled} onToggle={(v) => set("stats", { enabled: v })} globalOff={off}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["auto", "manual"] as const).map((m) => (
              <label key={m} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-bg-soft p-4 has-[:checked]:border-white/50 has-[:checked]:bg-surface-2">
                <input type="radio" name="stats-mode" className="mt-1 accent-white" checked={r.stats.mode === m} onChange={() => set("stats", { mode: m })} />
                <span>
                  <span className="block text-sm font-semibold">{m === "auto" ? "Calcular pela classe" : "Jogador informa"}</span>
                  <span className="block text-xs text-muted">{m === "auto" ? "Usa as fórmulas de cada classe e o NEX." : "Os valores são digitados e conferidos pelo mestre."}</span>
                </span>
              </label>
            ))}
          </div>
          {r.stats.mode === "auto" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Switch checked={r.stats.hpAddsVigor} onChange={(v) => set("stats", { hpAddsVigor: v })} label="Somar VIG à vida (inicial e por nível)" />
              <Switch checked={r.stats.peAddsPresence} onChange={(v) => set("stats", { peAddsPresence: v })} label="Somar PRE ao esforço (inicial e por nível)" />
            </div>
          )}
        </RuleSection>

        <RuleSection id="pericias" title="Perícias" description="Quantas perícias podem ser escolhidas, graus permitidos e catálogo da campanha." enabled={r.skills.enabled} onToggle={(v) => set("skills", { enabled: v })} globalOff={off}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["class", "custom"] as const).map((m) => (
              <label key={m} className="flex cursor-pointer gap-3 rounded-xl border border-line bg-bg-soft p-4 has-[:checked]:border-white/50 has-[:checked]:bg-surface-2">
                <input type="radio" name="pick-source" className="mt-1 accent-white" checked={r.skills.pickSource === m} onChange={() => set("skills", { pickSource: m })} />
                <span>
                  <span className="block text-sm font-semibold">{m === "class" ? "Definido pela classe" : "Quantidade fixa da campanha"}</span>
                  <span className="block text-xs text-muted">{m === "class" ? "Cada classe informa quantas perícias livres concede." : "Todos escolhem a mesma quantidade."}</span>
                </span>
              </label>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {r.skills.pickSource === "custom" && <Num label="Perícias livres" value={r.skills.customPicks} max={40} onChange={(v) => set("skills", { customPicks: v ?? 0 })} />}
            <div>
              <label className="label">Grau máximo na criação</label>
              <select className="input" value={r.skills.maxDegree} onChange={(e) => set("skills", { maxDegree: Number(e.target.value) })}>
                <option value={1}>Treinado</option>
                <option value={2}>Veterano</option>
                <option value={3}>Expert</option>
              </select>
            </div>
            <Num label="Pontos de treinamento" value={r.skills.upgradePoints} max={40} onChange={(v) => set("skills", { upgradePoints: v ?? 0 })} hint="Para promover perícias: Veterano custa 1, Expert 2." />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Switch checked={r.skills.addIntellect} onChange={(v) => set("skills", { addIntellect: v })} label="Somar INT às perícias livres" />
            <Switch checked={r.skills.requireAllPicks} onChange={(v) => set("skills", { requireAllPicks: v })} label="Exigir todas as escolhas antes do envio" />
          </div>
          <Text label="Orientação da etapa Perícias" multiline {...guide("pericias")} />
          <details className="rounded-xl border border-line bg-bg-soft">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium select-none">Catálogo de perícias ({catalog.length})</summary>
            <div className="border-t border-line p-4">
              <ul className="grid gap-2 sm:grid-cols-2">
                {catalog.map((s, i) => (
                  <li key={s.key} className="flex items-center gap-2">
                    <input className="input py-1.5 text-xs" value={s.name} maxLength={60} onChange={(e) => set("skills", { catalog: catalog.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)) })} aria-label="Nome da perícia" />
                    <select className="input w-24 py-1.5 text-xs" value={s.attr} onChange={(e) => set("skills", { catalog: catalog.map((x, idx) => (idx === i ? { ...x, attr: e.target.value as AttributeKey } : x)) })} aria-label="Atributo">
                      {ATTRIBUTES.map((a) => (
                        <option key={a} value={a}>
                          {ATTRIBUTE_LABELS[a].short}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn-ghost btn-sm text-danger hover:text-danger" onClick={() => confirm(`Remover "${s.name}" do catálogo? Ela também sai de origens e classes.`) && removeSkill(s.key)} aria-label={`Remover ${s.name}`}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex gap-2">
                <input className="input" placeholder="Nova perícia da campanha" value={newSkill.name} maxLength={60} onChange={(e) => setNewSkill({ ...newSkill, name: e.target.value })} />
                <select className="input w-24" value={newSkill.attr} onChange={(e) => setNewSkill({ ...newSkill, attr: e.target.value as AttributeKey })} aria-label="Atributo da nova perícia">
                  {ATTRIBUTES.map((a) => (
                    <option key={a} value={a}>
                      {ATTRIBUTE_LABELS[a].short}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-secondary shrink-0" onClick={addSkill}>
                  Adicionar
                </button>
              </div>
            </div>
          </details>
        </RuleSection>

        <RuleSection id="habilidades" title="Habilidades, poderes e rituais" description="Limites para a criação. Deixe em branco para não limitar." enabled={r.abilities.enabled} onToggle={(v) => set("abilities", { enabled: v })} globalOff={off}>
          <div className="grid gap-4 sm:grid-cols-4">
            <Num nullable label="Máx. habilidades" value={r.abilities.maxAbilities} onChange={(v) => set("abilities", { maxAbilities: v })} />
            <Num nullable label="Máx. poderes" value={r.abilities.maxPowers} onChange={(v) => set("abilities", { maxPowers: v })} />
            <Num nullable label="Máx. rituais" value={r.abilities.maxRituals} onChange={(v) => set("abilities", { maxRituals: v })} />
            <Num label="Círculo máximo" value={r.abilities.maxRitualCircle} min={1} max={4} onChange={(v) => set("abilities", { maxRitualCircle: v ?? 1 })} />
          </div>
          <div>
            <p className="label">Classes que podem começar com rituais (nenhuma marcada = todas)</p>
            <div className="flex flex-wrap gap-1.5">
              {r.classes.list.map((c) => {
                const on = r.abilities.ritualClasses.includes(c.id);
                return (
                  <button
                    type="button"
                    key={c.id}
                    aria-pressed={on}
                    onClick={() => set("abilities", { ritualClasses: on ? r.abilities.ritualClasses.filter((x) => x !== c.id) : [...r.abilities.ritualClasses, c.id] })}
                    className={cx("chip transition-colors", on ? "border-white/60 bg-white text-black" : "hover:text-ink")}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
          <Text label="Orientação da etapa Habilidades" multiline {...guide("habilidades")} />
        </RuleSection>

        <RuleSection id="inventario" title="Inventário" description="Capacidade de carga e itens permitidos na criação." enabled={r.inventory.enabled} onToggle={(v) => set("inventory", { enabled: v })} globalOff={off}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Num label="Carga base" value={r.inventory.slotsBase} max={100} onChange={(v) => set("inventory", { slotsBase: v ?? 0 })} />
            <Num label="Carga por ponto de FOR" value={r.inventory.slotsPerStrength} max={50} onChange={(v) => set("inventory", { slotsPerStrength: v ?? 0 })} />
            <Num label="Carga mínima" value={r.inventory.slotsMin} max={100} onChange={(v) => set("inventory", { slotsMin: v ?? 0 })} />
            <div>
              <label className="label">Categoria máxima</label>
              <select className="input" value={r.inventory.maxCategory} onChange={(e) => set("inventory", { maxCategory: Number(e.target.value) })}>
                {CATEGORY_LABELS.map((c, i) => (
                  <option key={c} value={i}>
                    Categoria {c}
                  </option>
                ))}
              </select>
            </div>
            <Num nullable label="Máximo de itens" value={r.inventory.maxItems} onChange={(v) => set("inventory", { maxItems: v })} />
          </div>
          <Text label="Orientação da etapa Inventário" multiline {...guide("inventario")} />
        </RuleSection>

        <RuleSection id="campos" title="Campos obrigatórios" description="O que precisa estar preenchido antes do envio, e perguntas extras da sua mesa." enabled={r.requiredFields.enabled} onToggle={(v) => set("requiredFields", { enabled: v })} globalOff={off}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["image", "Imagem do personagem"],
                ["age", "Idade"],
                ["playerName", "Nome do jogador"],
                ["appearance", "Aparência"],
                ["personality", "Personalidade"],
                ["history", "História"],
                ["objective", "Objetivo"],
              ] as const
            ).map(([k, label]) => (
              <Switch key={k} checked={r.requiredFields[k]} onChange={(v) => set("requiredFields", { [k]: v })} label={label} />
            ))}
          </div>
          <div>
            <p className="label">Perguntas personalizadas (etapa Toques finais)</p>
            <div className="space-y-2">
              {r.requiredFields.customFields.map((f, i) => {
                const upd = (patch: Partial<typeof f>) => set("requiredFields", { customFields: r.requiredFields.customFields.map((x, idx) => (idx === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={f.id} className="space-y-3 rounded-xl border border-line bg-bg-soft p-4">
                    <Text label="Pergunta" value={f.label} max={200} onChange={(v) => upd({ label: v })} />
                    <Text label="Ajuda (opcional)" value={f.help} max={1000} onChange={(v) => upd({ help: v })} />
                    <div className="flex flex-wrap items-center gap-6">
                      <Switch checked={f.required} onChange={(v) => upd({ required: v })} label="Obrigatória" />
                      <Switch checked={f.multiline} onChange={(v) => upd({ multiline: v })} label="Resposta longa" />
                      <button type="button" className="btn-ghost btn-sm ml-auto text-danger hover:text-danger" onClick={() => set("requiredFields", { customFields: r.requiredFields.customFields.filter((_, idx) => idx !== i) })}>
                        Remover
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm mt-3"
              onClick={() => set("requiredFields", { customFields: [...r.requiredFields.customFields, { id: uid("campo"), label: "Nova pergunta", help: "", required: true, multiline: true }] })}
            >
              + Adicionar pergunta
            </button>
          </div>
          <Text label="Orientação da etapa Toques finais" multiline {...guide("detalhes")} />
        </RuleSection>

        <RuleSection id="restricoes" title="Restrições específicas" description="Combinados que o jogador precisa confirmar antes de enviar a ficha." enabled={r.restrictions.enabled} onToggle={(v) => set("restrictions", { enabled: v })} globalOff={off}>
          <div className="space-y-2">
            {r.restrictions.items.map((it, i) => (
              <div key={it.id} className="flex gap-2">
                <textarea
                  className="input min-h-14"
                  maxLength={1000}
                  value={it.text}
                  onChange={(e) => set("restrictions", { items: r.restrictions.items.map((x, idx) => (idx === i ? { ...x, text: e.target.value } : x)) })}
                  aria-label="Texto da restrição"
                />
                <button type="button" className="btn-ghost btn-sm text-danger hover:text-danger" onClick={() => set("restrictions", { items: r.restrictions.items.filter((_, idx) => idx !== i) })}>
                  Remover
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => set("restrictions", { items: [...r.restrictions.items, { id: uid("restricao"), text: "Nova restrição" }] })}>
            + Adicionar restrição
          </button>
        </RuleSection>

        <section id="versoes" className="card scroll-mt-24 p-5 sm:p-6">
          <h2 className="font-display text-lg font-semibold">Versões das regras</h2>
          <p className="mt-0.5 mb-4 text-xs text-faint">
            Cada salvamento cria uma versão nova. Fichas enviadas ou aprovadas continuam presas à versão com que foram avaliadas; rascunhos seguem sempre a versão atual.
          </p>
          <ul className="divide-y divide-line text-sm">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <span>
                  <span className="font-semibold">v{v.version}</span>
                  {v.version === version && <span className="chip ml-2 border-success/40 text-success">atual</span>}
                  {v.note && <span className="ml-2 text-muted">{v.note}</span>}
                </span>
                <span className="text-xs text-faint">
                  {v.author} · {formatDate(v.created_at)} · {v.characters} ficha(s)
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-black/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0 flex-1 text-xs">
            {result ? (
              <p className={result.ok ? "text-success" : "text-danger"}>
                {result.text}
                {result.details && result.details.length > 1 && ` (+${result.details.length - 1} problema(s))`}
              </p>
            ) : !localCheck.success ? (
              <p className="text-danger">{localCheck.error.issues[0].message}</p>
            ) : dirty ? (
              <p className="text-warning">Alterações não salvas. Ao salvar, será criada a versão {version + 1}.</p>
            ) : (
              <p className="text-faint">Versão {version} em uso.</p>
            )}
          </div>
          <input className="input sm:max-w-64" placeholder="Nota da versão (opcional)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} aria-label="Nota da versão" />
          <button type="button" className="btn-primary" disabled={!dirty || pending || !localCheck.success} onClick={save}>
            {pending ? "Salvando..." : "Salvar regras"}
          </button>
        </div>
      </div>
      {result && !result.ok && result.details && (
        <div className="lg:col-start-2">
          <Callout tone="danger" title="Corrija antes de salvar">
            {result.details.map((d) => `• ${d.message}`).join("\n")}
          </Callout>
        </div>
      )}
    </div>
  );
}

function StatFormulas({ value, onChange }: { value: Pick<ClassDef, "hp" | "pe" | "san">; onChange: (patch: Partial<Pick<ClassDef, "hp" | "pe" | "san">>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {(
        [
          ["hp", "PV"],
          ["pe", "PE"],
          ["san", "SAN"],
        ] as const
      ).map(([k, label]) => (
        <div key={k} className="grid grid-cols-2 gap-2">
          <Num label={`${label} inicial`} value={value[k].base} max={200} onChange={(v) => onChange({ [k]: { ...value[k], base: v ?? 0 } })} />
          <Num label={`${label} por nível`} value={value[k].perLevel} max={50} onChange={(v) => onChange({ [k]: { ...value[k], perLevel: v ?? 0 } })} />
        </div>
      ))}
    </div>
  );
}

function ClassEditor({ c, catalog, pickSource, onChange, onRemove }: { c: ClassDef; catalog: { key: string; name: string }[]; pickSource: "class" | "custom"; onChange: (p: Partial<ClassDef>) => void; onRemove: () => void }) {
  return (
    <details className="rounded-xl border border-line bg-bg-soft">
      <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 select-none">
        <span className="text-sm font-medium">{c.name}</span>
        <span className="text-xs text-faint">
          {c.trails.length} trilha(s) · PV {c.hp.base}
        </span>
      </summary>
      <div className="space-y-5 border-t border-line p-4">
        <Text label="Nome" value={c.name} max={80} onChange={(v) => onChange({ name: v })} />
        <Text label="Descrição" multiline value={c.description} onChange={(v) => onChange({ description: v })} />
        <StatFormulas value={c} onChange={onChange} />
        <SkillPicker label="Perícias treinadas automaticamente" catalog={catalog} value={c.fixedSkills} onChange={(v) => onChange({ fixedSkills: v })} />
        <div>
          <p className="label">Escolhas obrigatórias (ex.: Luta ou Pontaria)</p>
          <div className="space-y-3">
            {c.skillGroups.map((g, gi) => (
              <div key={gi} className="rounded-lg border border-line p-3">
                <div className="mb-2 flex items-center gap-3">
                  <span className="text-xs text-muted">Escolher</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="input w-20 py-1"
                    value={g.count}
                    onChange={(e) => onChange({ skillGroups: c.skillGroups.map((x, i) => (i === gi ? { ...x, count: Math.max(1, Math.min(10, Number(e.target.value) || 1)) } : x)) })}
                    aria-label="Quantidade"
                  />
                  <span className="text-xs text-muted">entre:</span>
                  <button type="button" className="btn-ghost btn-sm ml-auto text-danger hover:text-danger" onClick={() => onChange({ skillGroups: c.skillGroups.filter((_, i) => i !== gi) })}>
                    Remover
                  </button>
                </div>
                <SkillPicker label="" catalog={catalog} value={g.options} onChange={(v) => onChange({ skillGroups: c.skillGroups.map((x, i) => (i === gi ? { ...x, options: v } : x)) })} />
              </div>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => onChange({ skillGroups: [...c.skillGroups, { options: [], count: 1 }] })}>
            + Adicionar escolha
          </button>
        </div>
        {pickSource === "class" && (
          <div className="max-w-xs">
            <Num label="Perícias livres da classe" value={c.extraSkills} max={40} onChange={(v) => onChange({ extraSkills: v ?? 0 })} />
          </div>
        )}
        <div>
          <p className="label">Trilhas</p>
          <div className="space-y-2">
            {c.trails.map((t, ti) => (
              <div key={t.id} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[14rem_1fr_auto]">
                <input className="input py-1.5" value={t.name} maxLength={80} onChange={(e) => onChange({ trails: c.trails.map((x, i) => (i === ti ? { ...x, name: e.target.value } : x)) })} aria-label="Nome da trilha" />
                <input className="input py-1.5" value={t.description} placeholder="Descrição" maxLength={4000} onChange={(e) => onChange({ trails: c.trails.map((x, i) => (i === ti ? { ...x, description: e.target.value } : x)) })} aria-label="Descrição da trilha" />
                <button type="button" className="btn-ghost btn-sm text-danger hover:text-danger" onClick={() => onChange({ trails: c.trails.filter((_, i) => i !== ti) })}>
                  ×
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => onChange({ trails: [...c.trails, { id: uid("trilha"), name: "Nova trilha", description: "" }] })}>
            + Adicionar trilha
          </button>
        </div>
        <button type="button" className="btn-danger btn-sm" onClick={() => confirm(`Remover a classe ${c.name}?`) && onRemove()}>
          Remover classe
        </button>
      </div>
    </details>
  );
}
