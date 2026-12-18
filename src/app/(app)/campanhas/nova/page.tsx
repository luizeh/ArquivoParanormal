import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { createCampaignAction } from "../actions";
import { CampaignForm } from "../campaign-form";

export const metadata: Metadata = { title: "Nova campanha" };

export default function NewCampaignPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/campanhas" className="btn-ghost btn-sm -ml-3 mb-4">
        ← Campanhas
      </Link>
      <PageHeader title="Nova campanha" description="Você será o mestre. A imagem de capa pode ser enviada logo depois de criar." />
      <CampaignForm action={createCampaignAction} mode="create" />
    </div>
  );
}
