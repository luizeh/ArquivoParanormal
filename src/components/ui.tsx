import Link from "next/link";
import type { ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/campanhas" className={cx("group flex items-center gap-2.5", className)}>
      <span className="grid size-8 place-items-center rounded-lg border border-line-strong bg-surface-2 shadow-[var(--shadow-glow)] transition-transform duration-300 ease-[var(--ease-out-soft)] group-hover:rotate-6">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5v17M3.5 12h17M6 6l12 12" opacity=".55" />
        </svg>
      </span>
      <span className="font-display text-[0.95rem] font-bold tracking-tight">
        Arquivo<span className="text-muted">Paranormal</span>
      </span>
    </Link>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("card p-5 sm:p-6", className)}>{children}</div>;
}

export function SectionTitle({ children, hint, actions }: { children: ReactNode; hint?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-base font-semibold">{children}</h2>
        {hint && <p className="mt-0.5 text-xs text-faint">{hint}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-faint">{hint}</p>}
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

export function Callout({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: ReactNode; children: ReactNode }) {
  const tones = {
    info: "border-info/30 bg-info/[0.06] text-info",
    warning: "border-warning/30 bg-warning/[0.06] text-warning",
    danger: "border-danger/30 bg-danger/[0.07] text-danger",
    success: "border-success/30 bg-success/[0.06] text-success",
  };
  const icons = { info: "i", warning: "!", danger: "×", success: "✓" };
  return (
    <div className={cx("flex gap-3 rounded-xl border px-4 py-3 text-sm animate-fade-in", tones[tone])}>
      <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full border border-current text-[0.65rem] font-bold">{icons[tone]}</span>
      <div className="min-w-0 text-ink/85">
        {title && <p className="mb-0.5 font-semibold text-ink">{title}</p>}
        <div className="whitespace-pre-wrap">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-dashed border-line-strong px-6 py-12 text-center">
      <p className="font-display font-semibold">{title}</p>
      {children && <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  draft: "border-line-strong text-muted",
  pending: "border-warning/40 text-warning bg-warning/[0.06]",
  approved: "border-success/40 text-success bg-success/[0.06]",
  changes_requested: "border-info/40 text-info bg-info/[0.06]",
  rejected: "border-danger/40 text-danger bg-danger/[0.06]",
};

export const STATUS_TEXT: Record<string, string> = {
  draft: "Rascunho",
  pending: "Aguardando aprovação",
  approved: "Aprovada",
  changes_requested: "Correção solicitada",
  rejected: "Reprovada",
};

export function StatusBadge({ status, changed }: { status: string; changed?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cx("chip", STATUS_STYLE[status])}>
        <span className="size-1.5 rounded-full bg-current" />
        {STATUS_TEXT[status] ?? status}
      </span>
      {changed && <span className="chip border-violet/40 text-violet">Alterada após aprovação</span>}
    </span>
  );
}

export function Portrait({ uploadId, name, size = "md", className }: { uploadId: string | null; name: string; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const sizes = { sm: "size-10 rounded-lg text-sm", md: "size-14 rounded-xl text-lg", lg: "size-24 rounded-2xl text-3xl", xl: "size-40 rounded-[1.25rem] text-5xl" };
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  return (
    <div className={cx("relative shrink-0 overflow-hidden border border-line bg-surface-2", sizes[size], className)}>
      {uploadId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/arquivos/${uploadId}`} alt={name ? `Imagem de ${name}` : "Imagem do personagem"} className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center font-display font-bold text-faint">{initials}</span>
      )}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "hp" | "san" | "pe" | "plain" }) {
  const tones = { hp: "text-danger", san: "text-info", pe: "text-warning", plain: "text-ink" };
  return (
    <div className="rounded-xl border border-line bg-bg-soft px-3 py-2.5">
      <p className="eyebrow">{label}</p>
      <p className={cx("mt-0.5 font-display text-xl font-bold tabular-nums", tones[tone ?? "plain"])}>{value}</p>
    </div>
  );
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
