import { describe, expect, it } from "vitest";
import {
  attributeBudget,
  attributeStepCheck,
  blockingForSave,
  derivedValues,
  normalizeSheet,
  skillSummary,
  validateSheet,
} from "@/lib/rules/engine";
import { blankRuleset, ordemParanormalTemplate, rulesetSchema, type Ruleset } from "@/lib/rules/ruleset";
import { emptySheet, type Sheet } from "@/lib/rules/sheet";
import { diffSheets, needsReapproval } from "@/lib/rules/diff";

const ctx = { hasImage: false };

function sheet(patch: Partial<Sheet> = {}): Sheet {
  return { ...emptySheet(), ...patch };
}

function rules(mut?: (r: Ruleset) => void): Ruleset {
  const r = ordemParanormalTemplate();
  mut?.(r);
  return rulesetSchema.parse(r);
}

const codes = (issues: ReturnType<typeof validateSheet>) => issues.map((i) => `${i.rule}/${i.blocking}`);

describe("orçamento de atributos", () => {
  it("mostra disponíveis, utilizados e restantes", () => {
    const r = rules((x) => (x.attributes.points = 5));
    const s = sheet({ attributes: { agi: 2, for: 2, int: 2, pre: 1, vig: 1 } });
    expect(attributeBudget(r, s)).toMatchObject({ available: 5, used: 3, remaining: 2 });
  });

  it("devolve pontos quando um atributo é reduzido abaixo do valor inicial", () => {
    const r = rules();
    const s = sheet({ attributes: { agi: 0, for: 1, int: 1, pre: 1, vig: 1 } });
    expect(attributeBudget(r, s)).toMatchObject({ available: 5, used: 0, remaining: 5, reductions: 1 });
  });

  it("impede ultrapassar o orçamento", () => {
    const r = rules((x) => (x.attributes.points = 2));
    const s = sheet({ attributes: { agi: 2, for: 2, int: 1, pre: 1, vig: 1 } });
    const check = attributeStepCheck(r, s, "int", 1);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.reason).toMatch(/não tem mais pontos/);
  });

  it("impede passar do máximo e reduzir mais atributos que o permitido", () => {
    const r = rules();
    const s = sheet({ attributes: { agi: 3, for: 0, int: 1, pre: 1, vig: 1 } });
    expect(attributeStepCheck(r, s, "agi", 1).ok).toBe(false);
    expect(attributeStepCheck(r, s, "int", -1).ok).toBe(false);
  });

  it("bloqueia salvar com pontos excedentes e bloqueia o envio com pontos sobrando", () => {
    const r = rules();
    const over = validateSheet(r, sheet({ attributes: { agi: 3, for: 3, int: 2, pre: 1, vig: 1 } }), ctx);
    expect(blockingForSave(over).some((i) => i.rule === "attributes")).toBe(true);

    const under = validateSheet(r, sheet({ attributes: { agi: 2, for: 1, int: 1, pre: 1, vig: 1 } }), ctx);
    const attr = under.filter((i) => i.rule === "attributes");
    expect(attr).toHaveLength(1);
    expect(attr[0].blocking).toBe("submit");
    expect(attr[0].message).toMatch(/restam 3 pontos/);
  });

  it("aceita distribuição incompleta quando a regra não exige gastar tudo", () => {
    const r = rules((x) => (x.attributes.requireAllSpent = false));
    const issues = validateSheet(r, sheet(), ctx);
    expect(issues.filter((i) => i.rule === "attributes")).toHaveLength(0);
  });
});

describe("interruptores de validação", () => {
  const bad = sheet({
    identity: { ...emptySheet().identity, name: "Teste" },
    nex: 50,
    attributes: { agi: 5, for: 5, int: 5, pre: 5, vig: 5 },
  });

  it("com o interruptor geral desligado, só restam validações técnicas", () => {
    const r = rules((x) => (x.validationEnabled = false));
    expect(validateSheet(r, bad, ctx)).toHaveLength(0);
  });

  it("validação técnica continua ativa mesmo com tudo desligado", () => {
    const r = rules((x) => (x.validationEnabled = false));
    const issues = validateSheet(r, sheet({ freeSkills: ["hackear-a-matrix"] }), ctx);
    expect(codes(issues)).toContain("integrity/always");
    expect(codes(issues)).toContain("integrity/submit"); // nome vazio
  });

  it("desliga regras individualmente", () => {
    const r = rules((x) => {
      x.attributes.enabled = false;
      x.nex.enabled = true;
    });
    const issues = validateSheet(r, bad, ctx);
    expect(issues.some((i) => i.rule === "attributes")).toBe(false);
    expect(issues.some((i) => i.rule === "nex")).toBe(true);
  });
});

describe("perícias", () => {
  it("concede perícias de origem e classe e conta escolhas livres com INT", () => {
    const r = rules();
    const s = sheet({ originId: "academico", classId: "ocultista", attributes: { agi: 1, for: 1, int: 2, pre: 1, vig: 1 } });
    const sum = skillSummary(r, s);
    expect(sum.granted.map((g) => g.key).sort()).toEqual(["ciencias", "investigacao", "ocultismo", "vontade"]);
    expect(sum.freeAllowed).toBe(3 + 2);
  });

  it("perícia repetida entre origem e classe vira escolha extra", () => {
    const r = rules();
    const s = sheet({ originId: "religioso", classId: "ocultista" }); // religião + vontade; ocultismo + vontade
    const sum = skillSummary(r, s);
    expect(sum.duplicateBonus).toBe(1);
    expect(sum.freeAllowed).toBe(3 + 1 + 1);
  });

  it("valida grupos da classe e limite de escolhas livres", () => {
    const r = rules();
    const base = sheet({ originId: "atleta", classId: "combatente" }); // 1 + INT(1) = 2 livres
    const missing = validateSheet(r, base, ctx).filter((i) => i.rule === "skills");
    expect(missing.every((i) => i.blocking === "submit")).toBe(true);
    expect(missing).toHaveLength(3);

    const tooMany = validateSheet(
      r,
      { ...base, skillGroupPicks: [["luta"], ["fortitude"]], freeSkills: ["crime", "tatica", "medicina"] },
      ctx,
    ).filter((i) => i.rule === "skills");
    expect(tooMany).toHaveLength(1);
    expect(tooMany[0].blocking).toBe("always");

    const ok = validateSheet(r, { ...base, skillGroupPicks: [["luta"], ["fortitude"]], freeSkills: ["crime", "tatica"] }, ctx);
    expect(ok.filter((i) => i.rule === "skills")).toHaveLength(0);
  });

  it("respeita grau máximo e pontos de treinamento", () => {
    const r = rules((x) => {
      x.skills.maxDegree = 2;
      x.skills.upgradePoints = 1;
    });
    const s = sheet({ originId: "atleta", classId: "especialista", skillDegrees: { acrobacia: 3 } });
    const issues = validateSheet(r, s, ctx).filter((i) => i.rule === "skills" && i.blocking === "always");
    expect(issues.map((i) => i.message).join(" ")).toMatch(/Expert/);
    expect(issues.map((i) => i.message).join(" ")).toMatch(/pontos de treinamento/);
  });
});

describe("classe, NEX e derivados", () => {
  it("calcula PV/PE/SAN pela classe e NEX", () => {
    const r = rules((x) => {
      x.nex.max = 99;
    });
    const s = sheet({ classId: "combatente", nex: 10, attributes: { agi: 1, for: 1, int: 1, pre: 2, vig: 3 } });
    const d = derivedValues(r, s);
    expect(d.hp).toBe(20 + 3 + (4 + 3));
    expect(d.pe).toBe(2 + 2 + (2 + 2));
    expect(d.san).toBe(12 + 3);
    expect(d.defense).toBe(11);
  });

  it("exige trilha a partir do NEX configurado e impede antes", () => {
    const r = rules((x) => (x.nex.max = 99));
    const early = validateSheet(r, sheet({ classId: "combatente", nex: 5, trailId: "guerreiro" }), ctx);
    expect(early.some((i) => i.field === "trail" && i.blocking === "always")).toBe(true);
    const late = validateSheet(r, sheet({ classId: "combatente", nex: 10 }), ctx);
    expect(late.some((i) => i.field === "trail" && i.blocking === "submit")).toBe(true);
  });

  it("limita o NEX inicial", () => {
    const issues = validateSheet(rules(), sheet({ nex: 10 }), ctx);
    expect(issues.find((i) => i.rule === "nex")?.message).toMatch(/5%/);
  });

  it("mundano só quando permitido", () => {
    const issues = validateSheet(rules(), sheet({ classId: "mundano" }), ctx);
    expect(issues.some((i) => i.rule === "classes" && i.blocking === "always")).toBe(true);
    const ok = validateSheet(rules((x) => (x.classes.allowMundano = true)), sheet({ classId: "mundano" }), ctx);
    expect(ok.some((i) => i.rule === "classes")).toBe(false);
  });
});

describe("habilidades, inventário, campos e restrições", () => {
  it("limita rituais por classe, quantidade e círculo", () => {
    const r = rules((x) => {
      x.abilities.maxRituals = 1;
      x.abilities.maxRitualCircle = 1;
    });
    const ritual = { id: "r1", name: "Teste", description: "", element: "Sangue" as const, circle: 2 };
    const issues = validateSheet(r, sheet({ classId: "combatente", rituals: [ritual, { ...ritual, id: "r2" }] }), ctx);
    const msgs = issues.filter((i) => i.rule === "abilities").map((i) => i.message);
    expect(msgs.some((m) => /limite desta campanha é 1/.test(m))).toBe(true);
    expect(msgs.some((m) => /círculo/.test(m))).toBe(true);
    expect(msgs.some((m) => /Somente Ocultista/.test(m))).toBe(true);
  });

  it("controla carga e categoria do inventário", () => {
    const r = rules();
    const item = { id: "i1", name: "Kit", description: "", category: 2, slots: 3, quantity: 3 };
    const issues = validateSheet(r, sheet({ inventory: [item] }), ctx).filter((i) => i.rule === "inventory");
    expect(issues).toHaveLength(2); // 9 espaços > 5 (FOR 1) e categoria II > I
  });

  it("exige campos obrigatórios e restrições confirmadas apenas no envio", () => {
    const r = rules((x) => {
      x.requiredFields.image = true;
      x.requiredFields.history = true;
      x.requiredFields.customFields = [{ id: "medo", label: "Maior medo", help: "", required: true, multiline: true }];
      x.restrictions.items = [{ id: "sem-pvp", text: "Sem PvP" }];
    });
    const issues = validateSheet(r, sheet(), ctx).filter((i) => i.rule === "requiredFields" || i.rule === "restrictions");
    expect(issues).toHaveLength(4);
    expect(issues.every((i) => i.blocking === "submit")).toBe(true);

    const filled = sheet({
      identity: { ...emptySheet().identity, history: "..." },
      customAnswers: { medo: "Escuro" },
      acknowledgements: ["sem-pvp"],
    });
    const after = validateSheet(r, filled, { hasImage: true }).filter((i) => i.rule === "requiredFields" || i.rule === "restrictions");
    expect(after).toHaveLength(0);
  });
});

describe("normalização e diff", () => {
  it("remove perícias duplicadas, trilhas de outra classe e calcula status automáticos", () => {
    const r = rules();
    const s = normalizeSheet(
      r,
      sheet({ originId: "atleta", classId: "especialista", trailId: "guerreiro", freeSkills: ["acrobacia", "crime", "crime"] }),
    );
    expect(s.trailId).toBeNull();
    expect(s.freeSkills).toEqual(["crime"]);
    expect(s.stats.hp).toBe(16 + 1);
  });

  it("detecta mudanças e diferencia anotações de mudanças relevantes", () => {
    const r = blankRuleset();
    const a = sheet();
    const notesOnly = diffSheets(a, { ...a, notes: "nova nota" }, r);
    expect(notesOnly).toHaveLength(1);
    expect(needsReapproval(notesOnly)).toBe(false);
    const attr = diffSheets(a, { ...a, attributes: { ...a.attributes, agi: 3 } }, r);
    expect(attr[0]).toMatchObject({ label: "Agilidade", before: "1", after: "3" });
    expect(needsReapproval(attr)).toBe(true);
  });
});

describe("configuração das regras", () => {
  it("rejeita configurações incoerentes", () => {
    const r = ordemParanormalTemplate();
    r.attributes.min = 4;
    expect(rulesetSchema.safeParse(r).success).toBe(false);
    const r2 = ordemParanormalTemplate();
    r2.origins.list[0].skills = ["inexistente"];
    expect(rulesetSchema.safeParse(r2).success).toBe(false);
  });
});
