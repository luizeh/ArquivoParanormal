"use server";

import type { RollEvent } from "@/lib/dice/roll";
import { rollDice, saveDiceStyle } from "@/server/dice/rolls";
import type { ActionResult } from "@/server/errors";
import { withUser } from "@/server/session";

export async function rollDiceAction(campaignId: string, request: unknown): Promise<ActionResult<RollEvent>> {
  return withUser((u) => rollDice(u.id, campaignId, request));
}

export async function saveDiceStyleAction(style: string): Promise<ActionResult<void>> {
  return withUser((u) => saveDiceStyle(u.id, style));
}
