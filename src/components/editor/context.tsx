"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Issue } from "@/lib/rules/engine";
import type { Ruleset } from "@/lib/rules/ruleset";
import type { Sheet } from "@/lib/rules/sheet";
import { Callout, cx } from "../ui";

export type EditorCtx = {
  sheet: Sheet;
  update: (fn: (s: Sheet) => Sheet) => void;
  rules: Ruleset;
  issues: Issue[];
  /** Jogadores são impedidos de ultrapassar limites; o mestre é apenas avisado. */
  enforce: boolean;
  /** Mostra uma mensagem rápida explicando por que uma ação foi bloqueada. */
  notify: (message: string) => void;
  characterId: string;
  imageUploadId: string | null;
  setHasImage: (v: boolean) => void;
};

export const Ctx = createContext<EditorCtx | null>(null);

export function useEditor(): EditorCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useEditor fora do editor");
  return c;
}

export function newEntryId() {
  return crypto.randomUUID().slice(0, 8);
}

/** Problemas cujo campo começa com algum dos prefixos. */
export function useFieldIssues(...prefixes: string[]): Issue[] {
  const { issues } = useEditor();
  return issues.filter((i) => i.field && prefixes.some((p) => i.field === p || i.field!.startsWith(p + ".")));
}

export function IssueList({ issues, className }: { issues: Issue[]; className?: string }) {
  if (!issues.length) return null;
  return (
    <ul className={cx("space-y-1", className)} aria-live="polite">
      {issues.map((i) => (
        <li key={i.id} className={cx("flex gap-2 text-xs", i.blocking === "always" ? "text-danger" : "text-warning")}>
          <span aria-hidden>{i.blocking === "always" ? "✕" : "•"}</span>
          <span>{i.message}</span>
        </li>
      ))}
    </ul>
  );
}

export function FieldIssues({ field }: { field: string }) {
  const list = useFieldIssues(field);
  return <IssueList issues={list} className="mt-1.5" />;
}

/** Orientações do mestre para a etapa, exibidas junto aos campos. */
export function Guidance({ text, title = "Orientação do mestre" }: { text?: string; title?: string }) {
  if (!text?.trim()) return null;
  return (
    <Callout tone="info" title={title}>
      {text}
    </Callout>
  );
}

/** Resumo das regras ativas da etapa, gerado a partir da configuração. */
export function RuleSummary({ items, disabled }: { items: (string | false | null | undefined)[]; disabled?: boolean }) {
  const { rules } = useEditor();
  if (!rules.validationEnabled || disabled)
    return (
      <p className="rounded-lg border border-line bg-bg-soft px-3 py-2 text-xs text-faint">
        {rules.validationEnabled ? "O mestre desativou a validação desta etapa: o preenchimento é livre." : "O mestre desativou a validação da criação de personagens: o preenchimento é livre."}
      </p>
    );
  const list = items.filter(Boolean) as string[];
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((t) => (
        <span key={t} className="chip border-line-strong bg-bg-soft text-muted">
          {t}
        </span>
      ))}
    </div>
  );
}

export function StepHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div>
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
    </div>
  );
}

export function Counter({ label, value, tone }: { label: string; value: number | string; tone?: "ok" | "warn" | "bad" }) {
  const tones = { ok: "text-success", warn: "text-warning", bad: "text-danger" };
  return (
    <div className="rounded-xl border border-line bg-bg-soft px-4 py-3">
      <p className="text-[0.7rem] text-faint">{label}</p>
      <p className={cx("font-display text-2xl font-bold tabular-nums", tone ? tones[tone] : "text-ink")}>{value}</p>
    </div>
  );
}

export function Budget({ available, used, labels }: { available: number; used: number; labels: [string, string, string] }) {
  const remaining = available - used;
  const pct = available > 0 ? Math.min(100, (used / available) * 100) : used > 0 ? 100 : 0;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Counter label={labels[0]} value={available} />
        <Counter label={labels[1]} value={used} />
        <Counter label={labels[2]} value={remaining} tone={remaining < 0 ? "bad" : remaining === 0 ? "ok" : "warn"} />
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={used} aria-valuemax={available} aria-label={labels[1]}>
        <div
          className={cx("h-full rounded-full transition-all duration-500 ease-[var(--ease-out-soft)]", remaining < 0 ? "bg-danger" : remaining === 0 ? "bg-success" : "bg-white/80")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
