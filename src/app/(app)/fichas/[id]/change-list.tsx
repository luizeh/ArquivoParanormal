import type { Change } from "@/lib/rules/diff";

const clip = (s: string) => (s.length > 600 ? `${s.slice(0, 600)}…` : s);

export function ChangeList({ changes }: { changes: Change[] }) {
  if (!changes.length) return null;
  return (
    <ul className="space-y-3">
      {changes.map((c) => (
        <li key={c.field} className="rounded-xl border border-line bg-bg-soft p-3 text-xs">
          <p className="mb-1.5 font-semibold text-ink">{c.label}</p>
          <div className="grid gap-1.5">
            <p className="rounded-md bg-danger/10 px-2 py-1 whitespace-pre-wrap text-danger/90 line-through decoration-danger/40">{clip(c.before) || "(vazio)"}</p>
            <p className="rounded-md bg-success/10 px-2 py-1 whitespace-pre-wrap text-success">{clip(c.after) || "(vazio)"}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
