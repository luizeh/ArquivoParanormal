import { ATTRIBUTES, ATTRIBUTE_LABELS, CATEGORY_LABELS, DEGREE_LABELS } from "@/lib/rules/catalog";
import { derivedValues, finalStats, resolveClass, resolveOrigin, skillSummary } from "@/lib/rules/engine";
import type { Ruleset } from "@/lib/rules/ruleset";
import type { Sheet } from "@/lib/rules/sheet";
import { Card, SectionTitle, Stat } from "./ui";

/** Visualização organizada da ficha (somente leitura). */
export function SheetView({ sheet, rules, showNotes }: { sheet: Sheet; rules: Ruleset; showNotes: boolean }) {
  const stats = finalStats(rules, sheet);
  const d = derivedValues(rules, sheet);
  const sum = skillSummary(rules, sheet);
  const skills = rules.skills.catalog.filter((s) => sum.trained.has(s.key));

  const texts = [
    { title: "Aparência", text: sheet.identity.appearance },
    { title: "Personalidade", text: sheet.identity.personality },
    { title: "História", text: sheet.identity.history },
    { title: "Objetivo", text: sheet.identity.objective },
    ...rules.requiredFields.customFields.map((f) => ({ title: f.label, text: sheet.customAnswers[f.id] ?? "" })),
  ].filter((t) => t.text.trim());

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Vida" value={stats.hp} tone="hp" />
        <Stat label="Esforço" value={stats.pe} tone="pe" />
        <Stat label="Sanidade" value={stats.san} tone="san" />
        <Stat label="Defesa" value={d.defense} />
        <Stat label="Carga" value={`${d.slotsUsed}/${d.slots}`} />
      </div>

      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {ATTRIBUTES.map((a) => (
          <div key={a} className="card flex flex-col items-center p-3 sm:p-4">
            <span className="font-display text-3xl font-bold tabular-nums sm:text-4xl">{sheet.attributes[a]}</span>
            <span className="mt-1 text-[0.7rem] font-bold tracking-wider">{ATTRIBUTE_LABELS[a].short}</span>
            <span className="hidden text-[0.65rem] text-faint sm:block">{ATTRIBUTE_LABELS[a].name}</span>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionTitle hint={`${skills.length} perícia(s) treinada(s)`}>Perícias</SectionTitle>
          {skills.length ? (
            <ul className="divide-y divide-line text-sm">
              {skills.map((s) => {
                const t = sum.trained.get(s.key)!;
                const deg = DEGREE_LABELS[t.degree as 1 | 2 | 3];
                return (
                  <li key={s.key} className="flex items-center justify-between py-2">
                    <span>
                      {s.name} <span className="text-xs text-faint">({ATTRIBUTE_LABELS[s.attr].short})</span>
                    </span>
                    <span className="text-xs text-muted">
                      {deg.name} <span className="ml-1 font-semibold text-ink tabular-nums">+{deg.bonus}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nenhuma perícia treinada.</p>
          )}
        </Card>

        <div className="space-y-6">
          <FeatureCard title="Habilidades" items={sheet.abilities} />
          <FeatureCard title="Poderes" items={sheet.powers} />
          <FeatureCard title="Rituais" items={sheet.rituals.map((r) => ({ ...r, tag: `${r.element} · ${r.circle}º círculo` }))} />
        </div>
      </div>

      <Card>
        <SectionTitle hint={`${d.slotsUsed} de ${d.slots} espaços`}>Inventário</SectionTitle>
        {sheet.inventory.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-faint">
                <tr>
                  <th className="py-2 pr-3 font-medium">Item</th>
                  <th className="px-3 py-2 font-medium">Cat.</th>
                  <th className="px-3 py-2 font-medium">Espaços</th>
                  <th className="px-3 py-2 font-medium">Qtd.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sheet.inventory.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2 pr-3">
                      <p className="font-medium">{i.name}</p>
                      {i.description && <p className="text-xs whitespace-pre-wrap text-muted">{i.description}</p>}
                    </td>
                    <td className="px-3 py-2 text-muted">{CATEGORY_LABELS[i.category]}</td>
                    <td className="px-3 py-2 text-muted tabular-nums">{i.slots}</td>
                    <td className="px-3 py-2 text-muted tabular-nums">{i.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">Inventário vazio.</p>
        )}
      </Card>

      {texts.map((t) => (
        <Card key={t.title}>
          <SectionTitle>{t.title}</SectionTitle>
          <p className="prose-text">{t.text}</p>
        </Card>
      ))}

      {showNotes && sheet.notes.trim() && (
        <Card>
          <SectionTitle hint="Visível só para você e o mestre.">Anotações</SectionTitle>
          <p className="prose-text">{sheet.notes}</p>
        </Card>
      )}
    </div>
  );
}

function FeatureCard({ title, items }: { title: string; items: { id: string; name: string; description: string; tag?: string }[] }) {
  if (!items.length) return null;
  return (
    <Card>
      <SectionTitle>{title}</SectionTitle>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.id} className="rounded-xl border border-line bg-bg-soft p-3">
            <p className="text-sm font-semibold">
              {i.name || "Sem nome"} {i.tag && <span className="ml-1 text-xs font-normal text-faint">{i.tag}</span>}
            </p>
            {i.description && <p className="mt-1 text-xs whitespace-pre-wrap text-muted">{i.description}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function sheetHeadline(rules: Ruleset, sheet: Sheet): string {
  const cls = resolveClass(rules, sheet);
  const trail = cls?.trails.find((t) => t.id === sheet.trailId);
  const origin = resolveOrigin(rules, sheet);
  return [cls ? cls.name + (trail ? ` · ${trail.name}` : "") : "Sem classe", origin?.name ?? "Sem origem", `NEX ${sheet.nex}%`].join(" · ");
}
