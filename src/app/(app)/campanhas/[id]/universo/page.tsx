import Link from "next/link";
import { EmptyState, cx } from "@/components/ui";
import { requireMember } from "@/server/campaigns";
import { LORE_CATEGORIES, listLore, type LoreCategory } from "@/server/lore";
import { requireUser } from "@/server/session";

export default async function LorePage({ params, searchParams }: PageProps<"/campanhas/[id]/universo">) {
  const { id } = await params;
  const { categoria, q } = await searchParams;
  const user = await requireUser();
  const { role } = requireMember(user.id, id);
  const isMaster = role === "master";
  const all = listLore(user.id, id);
  const cat = typeof categoria === "string" && categoria in LORE_CATEGORIES ? (categoria as LoreCategory) : null;
  const query = typeof q === "string" ? q.trim().toLowerCase() : "";
  const entries = all.filter((e) => (!cat || e.category === cat) && (!query || `${e.title} ${e.summary} ${e.content}`.toLowerCase().includes(query)));
  const base = `/campanhas/${id}/universo`;

  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
      <aside className="space-y-4">
        {isMaster && (
          <Link href={`${base}/novo${cat ? `?categoria=${cat}` : ""}`} className="btn-primary w-full">
            Novo registro
          </Link>
        )}
        <form className="flex gap-2" action={base}>
          {cat && <input type="hidden" name="categoria" value={cat} />}
          <input name="q" defaultValue={query} placeholder="Buscar..." className="input" aria-label="Buscar no universo" />
        </form>
        <nav className="space-y-0.5 text-sm" aria-label="Categorias">
          <Link href={base} className={cx("flex justify-between rounded-lg px-3 py-1.5 transition-colors", !cat ? "bg-surface-2 text-ink" : "text-muted hover:text-ink")}>
            Tudo <span className="text-faint">{all.length}</span>
          </Link>
          {(Object.entries(LORE_CATEGORIES) as [LoreCategory, string][]).map(([k, label]) => (
            <Link key={k} href={`${base}?categoria=${k}`} className={cx("flex justify-between rounded-lg px-3 py-1.5 transition-colors", cat === k ? "bg-surface-2 text-ink" : "text-muted hover:text-ink")}>
              {label} <span className="text-faint">{all.filter((e) => e.category === k).length}</span>
            </Link>
          ))}
        </nav>
      </aside>

      <div>
        {entries.length === 0 ? (
          <EmptyState title={all.length ? "Nada encontrado" : "O arquivo do universo está vazio"}>
            {isMaster ? "Registre locais, organizações, personagens importantes e acontecimentos. Cada registro pode ser público ou privado." : "O mestre ainda não publicou informações aqui."}
          </EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {entries.map((e) => (
              <Link key={e.id} href={`${base}/${e.id}`} className="card group flex gap-4 overflow-hidden p-4 transition-colors hover:border-line-strong">
                {e.upload_id && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/arquivos/${e.upload_id}`} alt="" className="size-16 shrink-0 rounded-xl border border-line object-cover" />
                )}
                <div className="min-w-0">
                  <p className="eyebrow">{LORE_CATEGORIES[e.category]}</p>
                  <p className="mt-0.5 truncate font-display font-semibold">{e.title}</p>
                  {e.summary && <p className="mt-1 line-clamp-2 text-xs text-muted">{e.summary}</p>}
                  {isMaster && <span className={cx("chip mt-2", e.visibility === "private" ? "border-violet/40 text-violet" : "border-success/40 text-success")}>{e.visibility === "private" ? "Privado" : "Público"}</span>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
