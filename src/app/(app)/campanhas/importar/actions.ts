"use server";

import { revalidatePath } from "next/cache";
import { importCrisCampaign, type ImportResult } from "@/server/import-cris";
import { withUser } from "@/server/session";

export type ImportState = { error?: string; result?: ImportResult };

/** Recebe apenas a parte escolhida do arquivo (uma campanha ou as fichas avulsas). */
export async function importCrisAction(payload: string, choice: "campaign" | "own", fetchImages: boolean): Promise<ImportState> {
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return { error: "O arquivo não é um JSON válido." };
  }
  const r = await withUser((u) => importCrisCampaign(u.id, data, { campaignIndex: choice === "own" ? "own" : 0, fetchImages }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/campanhas");
  return { result: r.data };
}
