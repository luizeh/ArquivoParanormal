import Link from "next/link";
import { Logo } from "@/components/ui";
import { requireUser } from "@/server/session";
import { logoutAction } from "../(auth)/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-black/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <nav className="flex items-center gap-1 text-sm">
            <Link href="/campanhas" className="btn-ghost btn-sm hidden sm:inline-flex">
              Campanhas
            </Link>
            <span className="mx-2 hidden h-5 w-px bg-line sm:block" />
            <span className="hidden max-w-40 truncate text-muted sm:block" title={user.email}>
              {user.name}
            </span>
            <form action={logoutAction}>
              <button className="btn-ghost btn-sm">Sair</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <footer className="border-t border-line py-6 text-center text-xs text-faint">
        Arquivo Paranormal · feito por{" "}
        <a href="https://github.com/luizeh" target="_blank" rel="noreferrer" className="text-muted underline-offset-2 hover:text-ink hover:underline">
          luizeh
        </a>
      </footer>
    </>
  );
}
