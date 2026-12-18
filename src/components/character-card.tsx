import Link from "next/link";
import { Portrait, StatusBadge, formatDate } from "./ui";

export type CharacterCardData = {
  id: string;
  name: string;
  status: string;
  owner_name: string;
  image_upload_id: string | null;
  nex: number;
  class_name: string;
  changed_after_approval: boolean;
  updated_at: string;
};

export function CharacterCard({ c, showOwner = true }: { c: CharacterCardData; showOwner?: boolean }) {
  return (
    <Link
      href={`/fichas/${c.id}`}
      className="card group flex items-center gap-4 p-4 transition-all duration-300 ease-[var(--ease-out-soft)] hover:border-line-strong hover:bg-surface-2"
    >
      <Portrait uploadId={c.image_upload_id} name={c.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-display font-semibold">{c.name || "Sem nome"}</p>
        <p className="mt-0.5 truncate text-xs text-muted">
          {[c.class_name || "Sem classe", `NEX ${c.nex}%`, showOwner ? c.owner_name : null].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <StatusBadge status={c.status} changed={c.changed_after_approval} />
          <span className="hidden text-[0.7rem] text-faint sm:block">{formatDate(c.updated_at)}</span>
        </div>
      </div>
    </Link>
  );
}
