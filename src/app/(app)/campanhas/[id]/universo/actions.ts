"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createLore, deleteLore, updateLore } from "@/server/lore";
import { withUser } from "@/server/session";

export type LoreFormState = { error?: string; ok?: boolean };

function fields(form: FormData) {
  return {
    category: String(form.get("category") ?? ""),
    title: String(form.get("title") ?? ""),
    summary: String(form.get("summary") ?? ""),
    content: String(form.get("content") ?? ""),
    visibility: form.get("visibility") === "public" ? "public" : "private",
  };
}

export async function createLoreAction(campaignId: string, _: LoreFormState, form: FormData): Promise<LoreFormState> {
  const r = await withUser((u) => createLore(u.id, campaignId, fields(form)));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/campanhas/${campaignId}/universo`);
  redirect(`/campanhas/${campaignId}/universo/${r.data}`);
}

export async function updateLoreAction(campaignId: string, entryId: string, _: LoreFormState, form: FormData): Promise<LoreFormState> {
  const r = await withUser((u) => updateLore(u.id, entryId, fields(form)));
  if (!r.ok) return { error: r.error };
  revalidatePath(`/campanhas/${campaignId}/universo`, "layout");
  redirect(`/campanhas/${campaignId}/universo/${entryId}`);
}

export async function deleteLoreAction(campaignId: string, entryId: string) {
  const r = await withUser((u) => deleteLore(u.id, entryId));
  if (!r.ok) return r;
  revalidatePath(`/campanhas/${campaignId}/universo`);
  redirect(`/campanhas/${campaignId}/universo`);
}
