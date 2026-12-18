import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { getCurrentUser } from "@/server/session";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await getCurrentUser()) redirect("/campanhas");
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm animate-fade-up">
        <Logo className="mb-10 justify-center" />
        <div className="card p-6 sm:p-7">{children}</div>
        <p className="mt-6 text-center text-xs text-faint">
          Campanhas, fichas e regras de criação para Ordem Paranormal.
          <br />
          Feito por{" "}
          <a href="https://github.com/luizeh" target="_blank" rel="noreferrer" className="text-muted underline-offset-2 hover:text-ink hover:underline">
            luizeh
          </a>
        </p>
      </div>
    </main>
  );
}
