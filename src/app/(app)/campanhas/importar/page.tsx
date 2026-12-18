import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/session";
import { CrisImporter } from "./importer";

export const metadata: Metadata = { title: "Importar do C.R.I.S." };

export default async function ImportPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/campanhas" className="btn-ghost btn-sm -ml-3 mb-4">
        ← Campanhas
      </Link>
      <PageHeader
        title="Importar do C.R.I.S."
        description="Traz uma campanha e as fichas dela para cá como uma campanha nova, com você como mestre. Nada é alterado no C.R.I.S."
      />
      <CrisImporter />
    </div>
  );
}
