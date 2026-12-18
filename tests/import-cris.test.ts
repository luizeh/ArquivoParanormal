import { beforeEach, describe, expect, it } from "vitest";
import { resetDbForTests } from "@/server/db";
import { registerUser, type User } from "@/server/users";
import { currentRuleset, listCampaignsForUser } from "@/server/campaigns";
import { accessCharacter, characterHistory, listCharacters } from "@/server/characters";
import { crisExportSchema, htmlToText, importCrisCampaign, mapCrisCharacter, rulesForImport } from "@/server/import-cris";
import { AppError } from "@/server/errors";

/** Documento no formato salvo pelo C.R.I.S. (dados fictícios de teste). */
function crisCharacter(over: Record<string, unknown> = {}) {
  const skill = (name: string, attribute: string, trainingDegree = "0") => ({ name, attribute, trainingDegree, bonus: 0, otherBonus: 0, description: "<p>…</p>" });
  return {
    id: "abc123",
    name: "Agente Teste",
    player: "Fulano",
    nex: "35%",
    className: "Combatente",
    backgroundName: "Acadêmico",
    attributes: { str: 3, dex: 2, int: 1, con: 2, pre: 0 },
    maxPv: 51,
    maxPe: 12,
    maxSan: 30,
    sheetPictureURL: "",
    description: { anotation: "<p>Notas</p>", physical: "<p>Alto &amp; magro</p>", personal: "", history: "<p>Linha 1</p><p>Linha 2</p>", goal: "Sobreviver" },
    skills: [
      skill("Luta", "FOR", "10"),
      skill("Reflexos", "AGI", "5"),
      skill("Ciências", "INT", "5"),
      skill("Investigação", "INT", "5"),
      skill("Percepção", "PRE", "15"),
      skill("Acrobacia", "AGI"),
      skill("Perícia da Casa", "INT", "5"),
    ],
    powers: [{ name: "Saber é Poder", description: "<p>Poder de <strong>origem</strong>.</p>" }, { name: "", description: "" }],
    rituals: [{ name: "Amaldiçoar Arma", circle: "1", element: "Varia", execution: "padrão", range: "toque", description: "<p>Texto</p>" }],
    inventory: [{ name: "Lança", category: "0", slots: 1, type: "Corpo a Corpo", damage: "1d6", damageType: "Perfuração", criticalRange: 20, criticalMult: 2, description: "<p>Arma</p>" }],
    ...over,
  };
}

describe("conversão das fichas do C.R.I.S.", () => {
  it("converte HTML do editor em texto", () => {
    expect(htmlToText("<p>Olá <em>mundo</em></p><p>A &amp; B</p><ul><li>um</li></ul>")).toBe("Olá mundo\nA & B\n• um");
  });

  it("mapeia atributos, NEX, origem, classe, perícias e textos", () => {
    const raw = crisExportSchema.parse({ source: "cris", campaigns: [], ownCharacters: [crisCharacter()] }).ownCharacters[0];
    const rules = rulesForImport([raw]);
    const s = mapCrisCharacter(raw, rules);

    expect(s.identity).toMatchObject({ name: "Agente Teste", playerName: "Fulano", appearance: "Alto & magro", history: "Linha 1\nLinha 2", objective: "Sobreviver" });
    expect(s.notes).toBe("Notas");
    expect(s.nex).toBe(35);
    expect(s.attributes).toEqual({ agi: 2, for: 3, int: 1, pre: 0, vig: 2 });
    expect(s.originId).toBe("academico");
    expect(s.classId).toBe("combatente");
    // Luta e Reflexos atendem às escolhas do Combatente; perícias da origem não se repetem.
    expect(s.skillGroupPicks).toEqual([["luta"], ["reflexos"]]);
    expect(s.freeSkills).toContain("percepcao");
    expect(s.freeSkills).not.toContain("ciencias");
    expect(s.freeSkills).not.toContain("acrobacia");
    expect(s.skillDegrees).toEqual({ luta: 2, percepcao: 3 });
    // PV/PE/SAN ficam como no C.R.I.S.
    expect(rules.stats.mode).toBe("manual");
    expect(s.stats).toEqual({ hp: 51, pe: 12, san: 30 });
    expect(s.powers).toHaveLength(1);
    expect(s.powers[0].description).toBe("Poder de origem.");
    expect(s.rituals[0].description).toContain("Elemento: Varia");
    expect(s.rituals[0].description).toContain("Execução: padrão");
    expect(s.inventory[0].description).toContain("Dano: 1d6 Perfuração");
    expect(s.inventory[0].description).toContain("Crítico: 20/x2");
  });

  it("acrescenta às regras as origens, classes e perícias desconhecidas", () => {
    const raw = crisExportSchema.parse({
      source: "cris",
      campaigns: [],
      ownCharacters: [crisCharacter({ backgroundName: "Origem da Mesa", className: "Classe Nova" })],
    }).ownCharacters[0];
    const rules = rulesForImport([raw]);
    expect(rules.origins.list.some((o) => o.name === "Origem da Mesa")).toBe(true);
    expect(rules.classes.list.some((c) => c.name === "Classe Nova")).toBe(true);
    expect(rules.skills.catalog.some((k) => k.name === "Perícia da Casa")).toBe(true);
    const s = mapCrisCharacter(raw, rules);
    expect(s.originId).toBe("origem-da-mesa");
    expect(s.classId).toBe("classe-nova");
    expect(s.freeSkills).toContain("pericia-da-casa");
  });

  it("tolera campos ausentes ou com tipos errados", () => {
    const parsed = crisExportSchema.parse({
      source: "cris",
      campaigns: [{ name: "X", characters: [{ name: 5, attributes: "?", skills: "nada", nex: null }, "lixo"] }],
    });
    const c = parsed.campaigns[0].characters;
    expect(c).toHaveLength(1);
    const s = mapCrisCharacter(c[0], rulesForImport(c));
    expect(s.identity.name).toBe("5");
    expect(s.attributes.agi).toBe(1);
  });
});

describe("importação", () => {
  let master: User;
  beforeEach(async () => {
    resetDbForTests();
    master = await registerUser({ name: "Mestre", email: "mestre@teste.com", password: "senha-segura-1" });
  });

  const file = (characters: unknown[]) => ({
    source: "cris",
    campaigns: [{ id: "c1", name: "Campanha do C.R.I.S.", description: "<p>Descrição</p>", pictureURL: "https://exemplo.com/capa.png", characters }],
    ownCharacters: [],
  });

  it("cria a campanha com o usuário como mestre e as fichas aprovadas", async () => {
    const r = await importCrisCampaign(master.id, file([crisCharacter(), crisCharacter({ name: "" })]), { campaignIndex: 0 });
    expect(r.characters).toBe(2);
    const campaigns = listCampaignsForUser(master.id);
    expect(campaigns).toHaveLength(1);
    expect(campaigns[0]).toMatchObject({ name: "Campanha do C.R.I.S.", description: "Descrição", role: "master" });
    expect(currentRuleset(r.campaignId).version).toBe(2);

    const list = listCharacters(master.id, r.campaignId);
    expect(list.map((c) => c.name).sort()).toEqual(["Agente Teste", "Agente sem nome"]);
    expect(list.every((c) => c.status === "approved")).toBe(true);

    const id = list.find((c) => c.name === "Agente Teste")!.id;
    expect(accessCharacter(master.id, id).character.sheet.nex).toBe(35);
    const history = characterHistory(master.id, id);
    expect(history.some((e) => e.kind === "imported" && e.message.includes("Fulano"))).toBe(true);
  });

  it("só baixa imagens do armazenamento do Firebase", async () => {
    const r = await importCrisCampaign(master.id, file([crisCharacter({ sheetPictureURL: "http://127.0.0.1/x.png" })]), { campaignIndex: 0 });
    expect(r.images).toBe(0);
    expect(r.warnings.length).toBe(2);
  });

  it("recusa arquivos que não vieram da exportação", async () => {
    await expect(importCrisCampaign(master.id, { campaigns: [] }, { campaignIndex: 0 })).rejects.toBeInstanceOf(AppError);
    await expect(importCrisCampaign(master.id, file([]), { campaignIndex: 3 })).rejects.toBeInstanceOf(AppError);
    await expect(importCrisCampaign(master.id, file([]), { campaignIndex: "own" })).rejects.toBeInstanceOf(AppError);
    expect(listCampaignsForUser(master.id)).toHaveLength(0);
  });
});
