"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

export function Tabs({ items }: { items: { href: string; label: string; badge?: number; exact?: boolean }[] }) {
  const pathname = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Seções">
      {items.map((t) => {
        const active = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + "/");
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors",
              active ? "border-white text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
            {!!t.badge && <span className="grid min-w-5 place-items-center rounded-full bg-warning px-1.5 text-[0.65rem] font-bold text-black">{t.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
