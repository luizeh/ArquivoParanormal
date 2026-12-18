"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  addMemberByEmail,
  createCampaign,
  deleteCampaign,
  leaveCampaign,
  regenerateInvite,
  removeMember,
  saveRuleset,
  updateCampaign,
} from "@/server/campaigns";
import { createCharacter, transferCharacter } from "@/server/characters";
import { removeFiles } from "@/server/uploads";
import { withUser } from "@/server/session";
import type { ActionResult } from "@/server/errors";

export type FormState = { error?: string; ok?: boolean; message?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

function toFormState(r: ActionResult<unknown>, message?: string): FormState {
  return r.ok ? { ok: true, message } : { error: r.error };
}

function campaignFields(form: FormData) {
  return {
    name: str(form, "name"),
    description: str(form, "description"),
    setting: str(form, "setting"),
    story: str(form, "story"),
    system: str(form, "system"),
    generalInfo: str(form, "generalInfo"),
  };
}

export async function createCampaignAction(_: FormState, form: FormData): Promise<FormState> {
  const template = str(form, "template") === "blank" ? "blank" : "ordem";
  const r = await withUser((u) => createCampaign(u.id, campaignFields(form), template).id);
  if (!r.ok) return { error: r.error };
  redirect(`/campanhas/${r.data}`);
}

export async function updateCampaignAction(campaignId: string, _: FormState, form: FormData): Promise<FormState> {
  const settings = {
    allowPlayerCreate: form.get("allowPlayerCreate") === "on",
    maxCharactersPerPlayer: Number(form.get("maxCharactersPerPlayer") || 1),
    playersSeeApprovedSheets: form.get("playersSeeApprovedSheets") === "on",
  };
  const r = await withUser((u) => updateCampaign(u.id, campaignId, campaignFields(form), settings));
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  return toFormState(r, "Campanha atualizada.");
}

export async function deleteCampaignAction(campaignId: string, _: FormState, form: FormData): Promise<FormState> {
  const r = await withUser((u) => deleteCampaign(u.id, campaignId, str(form, "confirm")));
  if (!r.ok) return { error: r.error };
  removeFiles(r.data);
  redirect("/campanhas");
}

export async function addMemberAction(campaignId: string, _: FormState, form: FormData): Promise<FormState> {
  const r = await withUser((u) => addMemberByEmail(u.id, campaignId, str(form, "email")));
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  return toFormState(r, "Jogador adicionado.");
}

export async function removeMemberAction(campaignId: string, memberId: string) {
  const r = await withUser((u) => removeMember(u.id, campaignId, memberId));
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  return r;
}

export async function leaveCampaignAction(campaignId: string) {
  const r = await withUser((u) => leaveCampaign(u.id, campaignId));
  if (!r.ok) return r;
  redirect("/campanhas");
}

export async function regenerateInviteAction(campaignId: string) {
  const r = await withUser((u) => regenerateInvite(u.id, campaignId));
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  return r;
}

export async function saveRulesAction(campaignId: string, config: unknown, note: string) {
  const r = await withUser((u) => {
    const v = saveRuleset(u.id, campaignId, config, note);
    return { version: v.version };
  });
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  return r;
}

export async function createCharacterAction(campaignId: string, _: FormState, form: FormData): Promise<FormState> {
  const ownerId = str(form, "ownerId") || undefined;
  const r = await withUser((u) => createCharacter(u.id, campaignId, ownerId));
  if (!r.ok) return { error: r.error };
  redirect(`/fichas/${r.data}/editar`);
}

export async function transferCharacterAction(characterId: string, campaignId: string, _: FormState, form: FormData): Promise<FormState> {
  const r = await withUser((u) => transferCharacter(u.id, characterId, str(form, "ownerId")));
  revalidatePath(`/campanhas/${campaignId}`, "layout");
  revalidatePath(`/fichas/${characterId}`);
  return toFormState(r, "Vínculo atualizado.");
}
