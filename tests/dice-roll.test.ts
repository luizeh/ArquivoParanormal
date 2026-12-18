import { beforeEach, describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { resetDbForTests } from "@/server/db";
import { registerUser, type User } from "@/server/users";
import { createCampaign } from "@/server/campaigns";
import { rollDice } from "@/server/dice/rolls";
import { dieDef, indexOfLabel, readDirections } from "@/lib/dice/defs";
import { FRAME_STRIDE, ROT_SCALE, type RollEvent } from "@/lib/dice/roll";
import { AppError } from "@/server/errors";

let master: User;
let outsider: User;
let campaignId: string;

beforeEach(async () => {
  resetDbForTests();
  master = await registerUser({ name: "Mestre", email: "m@teste.com", password: "senha-segura-1" });
  outsider = await registerUser({ name: "Fora", email: "f@teste.com", password: "senha-segura-2" });
  campaignId = createCampaign(master.id, { name: "Mesa" }).id;
});

/** A face com o rótulo oficial, no modelo girado pela simetria, aponta para cima na pose final. */
function shownLabelIsUp(outcome: RollEvent) {
  for (const d of outcome.playback.dice) {
    const def = dieDef(d.type);
    const f = d.frames;
    const at = f.length - FRAME_STRIDE;
    const body = new Quaternion(f[at + 4] / ROT_SCALE, f[at + 5] / ROT_SCALE, f[at + 6] / ROT_SCALE, f[at + 7] / ROT_SCALE).normalize();
    const model = body.clone().multiply(new Quaternion(...d.relabel));
    const dir = readDirections(def)[indexOfLabel(def, d.label)].clone().applyQuaternion(model);
    expect(dir.dot(new Vector3(0, 1, 0))).toBeGreaterThan(0.98);
  }
}

describe("rolagem oficial", () => {
  it("o resultado sorteado aparece na face de cima de cada dado", async () => {
    let t = Date.now();
    for (const dice of [[{ type: "d20", count: 3 }], [{ type: "d4", count: 2 }, { type: "d6", count: 2 }], [{ type: "d100", count: 2 }], [{ type: "d10", count: 2 }, { type: "d8", count: 1 }, { type: "d12", count: 1 }]] as const) {
      // evita o limite de frequência entre rolagens do mesmo usuário
      while (Date.now() - t < 850) await new Promise((r) => setTimeout(r, 50));
      t = Date.now();
      const out = await rollDice(master.id, campaignId, { dice, modifier: 3 });
      shownLabelIsUp(out);
      const sum = out.groups.flatMap((g) => g.values).reduce((a, b) => a + b, 0);
      expect(out.total).toBe(sum + 3);
      for (const g of out.groups) for (const v of g.values) expect(v).toBeGreaterThanOrEqual(1);
    }
  }, 30_000);

  it("d100 combina dezenas e unidades (00 + 0 = 100)", async () => {
    const out = await rollDice(master.id, campaignId, { dice: [{ type: "d100", count: 5 }] });
    const dice = out.playback.dice;
    out.groups[0].values.forEach((v, i) => {
      const tens = Number(dice[i * 2].label);
      const units = Number(dice[i * 2 + 1].label);
      expect(tens + units === 0 ? 100 : tens + units).toBe(v);
    });
  });

  it("só participantes rolam, com limites", async () => {
    await expect(rollDice(outsider.id, campaignId, { dice: [{ type: "d20", count: 1 }] })).rejects.toBeInstanceOf(AppError);
    await expect(rollDice(master.id, campaignId, { dice: [{ type: "d100", count: 11 }] })).rejects.toThrow(/No máximo/);
    await expect(rollDice(master.id, campaignId, { dice: [{ type: "d7", count: 1 }] })).rejects.toBeInstanceOf(AppError);
  });
});
