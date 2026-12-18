import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDbForTests } from "@/server/db";
import { registerUser, type User } from "@/server/users";
import { addMemberByEmail, createCampaign, removeMember } from "@/server/campaigns";
import { createCharacter, saveCharacter } from "@/server/characters";
import { rollDice, rollHistory, rollableCharacters } from "@/server/dice/rolls";
import { joinRoom, participants } from "@/server/dice/room";
import { emptySheet } from "@/lib/rules/sheet";
import { AppError } from "@/server/errors";

let master: User;
let player: User;
let player2: User;
let campaignId: string;

beforeEach(async () => {
  resetDbForTests();
  // O limite de frequência entre rolagens não interessa aqui.
  vi.spyOn(Date, "now").mockImplementation(() => (vi.mocked(Date.now).mock.calls.length + 1) * 10_000);
  master = await registerUser({ name: "Mestre", email: "m@teste.com", password: "senha-segura-1" });
  player = await registerUser({ name: "Ana", email: "a@teste.com", password: "senha-segura-2" });
  player2 = await registerUser({ name: "Bia", email: "b@teste.com", password: "senha-segura-3" });
  campaignId = createCampaign(master.id, { name: "Mesa" }).id;
  addMemberByEmail(master.id, campaignId, "a@teste.com");
  addMemberByEmail(master.id, campaignId, "b@teste.com");
});

function connect(user: User, role: "master" | "player") {
  const events: { event: string; data: unknown }[] = [];
  let closed = false;
  const leave = joinRoom(campaignId, {
    id: `${user.id}-${Math.random()}`,
    userId: user.id,
    name: user.name,
    role,
    send: (event, data) => events.push({ event, data }),
    close: () => {
      closed = true;
      leave();
    },
  });
  return { rolls: () => events.filter((e) => e.event === "roll").map((e) => e.data as { id: string }), leave, isClosed: () => closed };
}

describe("sala compartilhada", () => {
  it("rolagem pública chega a todos, com a mesma trajetória", async () => {
    const m = connect(master, "master");
    const a = connect(player, "player");
    const b = connect(player2, "player");
    expect(participants(campaignId).map((p) => p.name)).toEqual(["Mestre", "Ana", "Bia"]);
    const out = await rollDice(player.id, campaignId, { dice: [{ type: "d20", count: 2 }] });
    for (const c of [m, a, b]) {
      expect(c.rolls()).toHaveLength(1);
      expect(c.rolls()[0]).toEqual(out);
    }
  });

  it("rolagem secreta do mestre não é enviada aos jogadores nem aparece no histórico deles", async () => {
    const m = connect(master, "master");
    const a = connect(player, "player");
    const secret = await rollDice(master.id, campaignId, { dice: [{ type: "d20", count: 1 }], visibility: "private" });
    expect(secret.visibility).toBe("private");
    expect(m.rolls().map((r) => r.id)).toEqual([secret.id]);
    expect(a.rolls()).toHaveLength(0);

    expect(rollHistory(player.id, campaignId)).toEqual({ public: [], private: [] });
    expect(rollHistory(master.id, campaignId).private.map((r) => r.id)).toEqual([secret.id]);
    expect(rollHistory(master.id, campaignId).public).toHaveLength(0);
  });

  it("jogador não consegue rolar em segredo", async () => {
    const out = await rollDice(player.id, campaignId, { dice: [{ type: "d6", count: 1 }], visibility: "private" });
    expect(out.visibility).toBe("public");
    expect(rollHistory(player2.id, campaignId).public.map((r) => r.id)).toEqual([out.id]);
  });

  it("quem é removido da campanha é desconectado e para de receber", async () => {
    const a = connect(player, "player");
    removeMember(master.id, campaignId, player.id);
    await rollDice(master.id, campaignId, { dice: [{ type: "d4", count: 1 }], visibility: "public" });
    expect(a.isClosed()).toBe(true);
    expect(a.rolls()).toHaveLength(0);
    expect(participants(campaignId).some((p) => p.userId === player.id)).toBe(false);
  });

  it("quem não participa não rola", async () => {
    const outsider = await registerUser({ name: "Fora", email: "f@teste.com", password: "senha-segura-4" });
    await expect(rollDice(outsider.id, campaignId, { dice: [{ type: "d20", count: 1 }] })).rejects.toBeInstanceOf(AppError);
  });
});

describe("rolagens pela ficha", () => {
  let characterId: string;
  beforeEach(() => {
    characterId = createCharacter(player.id, campaignId);
    // Salva como mestre: as regras de criação não o bloqueiam (Veterano em NEX 5%).
    saveCharacter(master.id, characterId, {
      ...emptySheet(),
      identity: { ...emptySheet().identity, name: "Agente Teste" },
      attributes: { agi: 1, for: 0, int: 3, pre: 2, vig: 1 },
      originId: "academico",
      classId: "especialista",
      freeSkills: ["percepcao"],
      skillDegrees: { percepcao: 2 },
    });
  });

  it("teste de perícia: d20 pelo atributo, fica com o maior, soma o grau", async () => {
    const out = await rollDice(player.id, campaignId, { characterId, test: { skill: "percepcao" }, modifier: 1 });
    expect(out.character?.name).toBe("Agente Teste");
    expect(out.label).toBe("Percepção (PRE)");
    expect(out.groups).toHaveLength(1);
    expect(out.groups[0]).toMatchObject({ type: "d20", keep: "highest" });
    expect(out.groups[0].values).toHaveLength(2);
    expect(out.modifier).toBe(11);
    expect(out.total).toBe(Math.max(...out.groups[0].values) + 11);
    expect(out.playback.dice).toHaveLength(2);
  });

  it("atributo 0: 2d20 e fica com o menor; perícia de origem conta como treinada", async () => {
    const forca = await rollDice(player.id, campaignId, { characterId, test: { attribute: "for" } });
    expect(forca.groups[0]).toMatchObject({ keep: "lowest" });
    expect(forca.total).toBe(Math.min(...forca.groups[0].values));
    const ciencias = await rollDice(player.id, campaignId, { characterId, test: { skill: "ciencias" } });
    expect(ciencias.modifier).toBe(5);
  });

  it("jogador não rola pelo personagem de outro; o mestre pode", async () => {
    await expect(rollDice(player2.id, campaignId, { characterId, test: { attribute: "int" } })).rejects.toBeInstanceOf(AppError);
    const byMaster = await rollDice(master.id, campaignId, { characterId, test: { attribute: "int" }, visibility: "private" });
    expect(byMaster.groups[0].values).toHaveLength(3);
    expect(rollableCharacters(player2.id, campaignId)).toHaveLength(0);
    expect(rollableCharacters(master.id, campaignId).map((c) => c.name)).toEqual(["Agente Teste"]);
    expect(rollableCharacters(player.id, campaignId)[0].skills.find((s) => s.key === "percepcao")?.bonus).toBe(10);
  });
});
