"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  checkAgainstCurrentRules,
  deleteCharacter,
  reviewCharacter,
  saveCharacter,
  submitCharacter,
  type ReviewDecision,
} from "@/server/characters";
import { withUser } from "@/server/session";

function refresh(id: string) {
  revalidatePath(`/fichas/${id}`, "layout");
}

export async function saveCharacterAction(id: string, sheet: unknown) {
  const r = await withUser((u) => {
    const res = saveCharacter(u.id, id, sheet);
    return { status: res.status, reopened: res.reopened, changed: res.changed, savedAt: new Date().toISOString() };
  });
  if (r.ok && r.data.changed) refresh(id);
  return r;
}

export async function submitCharacterAction(id: string, sheet: unknown) {
  const r = await withUser((u) => submitCharacter(u.id, id, sheet).status);
  if (r.ok) refresh(id);
  return r;
}

export async function reviewCharacterAction(id: string, decision: ReviewDecision, message: string) {
  const r = await withUser((u) => reviewCharacter(u.id, id, decision, message));
  if (r.ok) refresh(id);
  return r;
}

export async function checkCurrentRulesAction(id: string) {
  return withUser((u) => checkAgainstCurrentRules(u.id, id));
}

export async function deleteCharacterAction(id: string) {
  const r = await withUser((u) => deleteCharacter(u.id, id));
  if (!r.ok) return r;
  redirect(`/campanhas/${r.data}/fichas`);
}
