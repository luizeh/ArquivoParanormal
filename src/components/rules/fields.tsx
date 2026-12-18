"use client";

import type { ReactNode } from "react";
import { cx } from "../ui";

export function Switch({ checked, onChange, label, hint, strong }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; strong?: boolean }) {
  return (
    <div className="flex cursor-pointer items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors duration-200",
          checked ? "border-white/60 bg-white/90" : "border-line-strong bg-surface-2",
        )}
      >
        <span className={cx("absolute top-0.5 left-0.5 size-3.5 rounded-full transition-all duration-200 ease-[var(--ease-out-soft)]", checked ? "translate-x-4 bg-black" : "bg-faint")} />
      </button>
      <span onClick={() => onChange(!checked)}>
        <span className={cx("block text-sm", strong && "font-semibold")}>{label}</span>
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </span>
    </div>
  );
}

export function Num({ label, value, onChange, min = 0, max = 999, hint, nullable }: { label: string; value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; hint?: string; nullable?: boolean }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input
        type="number"
        className="input"
        min={min}
        max={max}
        value={value ?? ""}
        placeholder={nullable ? "Sem limite" : undefined}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "" && nullable) return onChange(null);
          const n = Math.floor(Number(raw));
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
        }}
      />
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}

export function Text({ label, value, onChange, multiline, hint, placeholder, max = 4000 }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; hint?: string; placeholder?: string; max?: number }) {
  return (
    <div>
      <label className="label">{label}</label>
      {multiline ? (
        <textarea className="input min-h-20" maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="input" maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}

export function SkillPicker({ catalog, value, onChange, label }: { catalog: { key: string; name: string }[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex flex-wrap gap-1">
        {catalog.map((s) => {
          const on = value.includes(s.key);
          return (
            <button
              type="button"
              key={s.key}
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((k) => k !== s.key) : [...value, s.key])}
              className={cx("chip text-[0.7rem] transition-colors", on ? "border-white/60 bg-white text-black" : "hover:border-line-strong hover:text-ink")}
            >
              {s.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RuleSection({
  id,
  title,
  description,
  enabled,
  onToggle,
  globalOff,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  enabled?: boolean;
  onToggle?: (v: boolean) => void;
  globalOff?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className="card scroll-mt-24 p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">{title}</h2>
          {description && <p className="mt-0.5 max-w-xl text-xs text-faint">{description}</p>}
        </div>
        {onToggle && (
          <div className="flex items-center gap-2">
            {globalOff && enabled && <span className="chip border-warning/40 text-warning">Sem efeito: validação geral desligada</span>}
            <Switch checked={!!enabled} onChange={onToggle} label={enabled ? "Validação ativa" : "Validação desativada"} />
          </div>
        )}
      </div>
      <div className={cx("space-y-5 transition-opacity", onToggle && !enabled && "opacity-60")}>{children}</div>
    </section>
  );
}
