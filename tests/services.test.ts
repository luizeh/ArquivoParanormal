import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import { resetDbForTests } from "@/server/db";
import { authenticate, createSession, registerUser, userFromSession, type User } from "@/server/users";
import {
  addMemberByEmail,
  createCampaign,
  currentRuleset,
  joinByInvite,
  listCampaignsForUser,
  listMembers,
  removeMember,
  requireMaster,
  saveRuleset,
  updateCampaign,
} from "@/server/campaigns";
import {
  accessCharacter,
  changesSinceApproval,
  characterHistory,
  checkAgainstCurrentRules,
  createCharacter,
  deleteCharacter,
  listCharacters,
  reviewCharacter,
  saveCharacter,
  setCharacterImage,
  submitCharacter,
} from "@/server/characters";
import { createLore, getLore, listLore } from "@/server/lore";
import { readUpload, sniffImage } from "@/server/uploads";
import { AppError } from "@/server/errors";
import { emptySheet, type Sheet } from "@/lib/rules/sheet";

let master: User;
let player: User;
let other: User;
let campaignId: string;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

/** Ficha válida para o modelo Ordem Paranormal (NEX 5%, Especialista, Acadêmico). */
function validSheet(name = "Ismael Saldanha"): Sheet {
  return {
    ...emptySheet(),
    identity: { ...emptySheet().identity, name, age: "32" },
    nex: 5,
    attributes: { agi: 1, for: 1, int: 3, pre: 3, vig: 1 },
    originId: "academico",
    classId: "especialista",
    freeSkills: ["medicina", "tecnologia", "percepcao", "atualidades", "intuicao", "diplomacia", "vontade", "pilotagem", "crime", "ocultismo"],
  };
}

function expectError(fn: () => unknown, kind?: AppError["kind"]) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    if (kind) expect((e as AppError).kind).toBe(kind);
    return e as AppError;
  }
  throw new Error("Era esperado um erro.");
}

beforeEach(async () => {
  resetDbForTests();
  master = await registerUser({ name: "Mestre", email: "mestre@teste.com", password: "senha-segura-1" });
  player = await registerUser({ name: "Jogador", email: "jogador@teste.com", password: "senha-segura-2" });
  other = await registerUser({ name: "Outro", email: "outro@teste.com", password: "senha-segura-3" });
  campaignId = createCampaign(master.id, { name: "Campanha 2072", system: "Ordem Paranormal" }).id;
  addMemberByEmail(master.id, campaignId, "jogador@teste.com");
});

describe("autenticação", () => {
  it("autentica com senha correta e cria sessão", async () => {
    const u = await authenticate("JOGADOR@teste.com", "senha-segura-2");
    const { token } = createSession(u.id);
    expect(userFromSession(token)?.id).toBe(player.id);
    expect(userFromSession("token-invalido")).toBeNull();
  });

  it("rejeita senha errada e e-mail duplicado", async () => {
    await expect(authenticate("jogador@teste.com", "errada")).rejects.toThrow(/incorretos/);
    await expect(registerUser({ name: "Xavier", email: "jogador@teste.com", password: "12345678" })).rejects.toThrow(/Já existe/);
  });
});

describe("campanhas e permissões", () => {
  it("lista a campanha para mestre e jogador com papéis corretos", () => {
    expect(listCampaignsForUser(master.id)[0].role).toBe("master");
    expect(listCampaignsForUser(player.id)[0].role).toBe("player");
    expect(listCampaignsForUser(other.id)).toHaveLength(0);
  });

  it("não membros não acessam nada", () => {
    expectError(() => listMembers(other.id, campaignId), "not_found");
    expectError(() => createCharacter(other.id, campaignId), "not_found");
  });

  it("jogador não executa ações de mestre", () => {
    expectError(() => requireMaster(player.id, campaignId), "forbidden");
    expectError(() => updateCampaign(player.id, campaignId, { name: "Hack" }), "forbidden");
    expectError(() => saveRuleset(player.id, campaignId, currentRuleset(campaignId).config), "forbidden");
  });

  it("jogador não vê e-mail dos outros participantes", () => {
    const members = listMembers(player.id, campaignId);
    expect(members.find((m) => m.user_id === master.id)?.email).toBe("");
  });

  it("entra por convite e é removido", () => {
    const { invite_code } = requireMaster(master.id, campaignId);
    joinByInvite(other.id, invite_code);
    expect(listMembers(master.id, campaignId)).toHaveLength(3);
    removeMember(master.id, campaignId, other.id);
    expect(listMembers(master.id, campaignId)).toHaveLength(2);
  });

  it("universo: privado só para o mestre", () => {
    const pub = createLore(master.id, campaignId, { category: "local", title: "Sede da Ordem", visibility: "public" });
    const priv = createLore(master.id, campaignId, { category: "evento", title: "Segredo", visibility: "private" });
    expect(listLore(player.id, campaignId).map((e) => e.id)).toEqual([pub]);
    expect(listLore(master.id, campaignId)).toHaveLength(2);
    expectError(() => getLore(player.id, priv), "not_found");
    expectError(() => createLore(player.id, campaignId, { category: "nota", title: "x", visibility: "public" }), "forbidden");
  });
});

describe("fichas", () => {
  it("jogador cria, salva rascunho incompleto e não consegue enviar com pendências", () => {
    const id = createCharacter(player.id, campaignId);
    const draft = { ...emptySheet(), identity: { ...emptySheet().identity, name: "Rascunho" } };
    const res = saveCharacter(player.id, id, draft);
    expect(res.issues.some((i) => i.blocking === "submit")).toBe(true);
    const err = expectError(() => submitCharacter(player.id, id, draft), "invalid");
    expect((err.details as { issues: unknown[] }).issues.length).toBeGreaterThan(0);
  });

  it("bloqueia o jogador que ultrapassa limites até no rascunho, mas não o mestre", () => {
    const id = createCharacter(player.id, campaignId);
    const over = { ...validSheet(), attributes: { agi: 3, for: 3, int: 3, pre: 3, vig: 3 } };
    const err = expectError(() => saveCharacter(player.id, id, over), "invalid");
    expect(err.message).toMatch(/máximo|pontos/);
    const res = saveCharacter(master.id, id, over);
    expect(res.changed).toBe(true);
    expect(res.issues.some((i) => i.blocking === "always")).toBe(true);
  });

  it("validações técnicas valem mesmo com regras desligadas", () => {
    const rules = currentRuleset(campaignId).config;
    saveRuleset(master.id, campaignId, { ...rules, validationEnabled: false });
    const id = createCharacter(player.id, campaignId);
    expectError(() => saveCharacter(player.id, id, { ...validSheet(), attributes: { agi: 50 } }), "invalid");
    // Regras de campanha desligadas: distribuição livre é aceita.
    const free = saveCharacter(player.id, id, { ...validSheet(), attributes: { agi: 5, for: 5, int: 5, pre: 5, vig: 5 } });
    expect(free.issues).toHaveLength(0);
  });

  it("fluxo completo: envio, correção, reenvio e aprovação", () => {
    const id = createCharacter(player.id, campaignId);
    submitCharacter(player.id, id, validSheet());
    expect(accessCharacter(player.id, id).character.status).toBe("pending");

    expectError(() => reviewCharacter(player.id, id, "approve", ""), "forbidden");
    expectError(() => reviewCharacter(master.id, id, "request_changes", " "), "invalid");
    reviewCharacter(master.id, id, "request_changes", "Explique melhor a morte do Davi.");
    expect(accessCharacter(player.id, id).character.status).toBe("changes_requested");

    const fixed = validSheet();
    fixed.identity.history = "Seu filho, Davi, morreu de forma paranormal.";
    submitCharacter(player.id, id, fixed);
    reviewCharacter(master.id, id, "approve", "");
    const ch = accessCharacter(player.id, id).character;
    expect(ch.status).toBe("approved");
    expect(ch.approved_revision_id).not.toBeNull();

    const kinds = characterHistory(master.id, id).map((e) => e.kind);
    expect(kinds).toEqual(["approved", "submitted", "changes_requested", "submitted", "created"]);
  });

  it("alteração do jogador em ficha aprovada volta para aprovação com diff; anotações não", () => {
    const id = createCharacter(player.id, campaignId);
    submitCharacter(player.id, id, validSheet());
    reviewCharacter(master.id, id, "approve", "");

    const notes = { ...validSheet(), notes: "Lembrar do caderno do Davi." };
    expect(saveCharacter(player.id, id, notes).reopened).toBe(false);
    expect(accessCharacter(player.id, id).character.status).toBe("approved");

    const changed = { ...notes, identity: { ...notes.identity, age: "33" } };
    const res = saveCharacter(player.id, id, changed);
    expect(res.reopened).toBe(true);
    const ch = accessCharacter(master.id, id).character;
    expect(ch.status).toBe("pending");
    expect(ch.changed_after_approval).toBe(true);
    const diff = changesSinceApproval(master.id, id);
    expect(diff.map((d) => d.label).sort()).toEqual(["Anotações", "Idade"]);
    expect(characterHistory(master.id, id)[0].kind).toBe("edited_after_approval");
  });

  it("mudança nas regras não invalida fichas aprovadas; rascunhos seguem as regras atuais", () => {
    const approved = createCharacter(player.id, campaignId);
    submitCharacter(player.id, approved, validSheet());
    reviewCharacter(master.id, approved, "approve", "");
    const v1 = currentRuleset(campaignId);

    const stricter = structuredClone(v1.config);
    stricter.attributes.max = 2;
    const v2 = saveRuleset(master.id, campaignId, stricter, "Máximo 2");
    expect(v2.version).toBe(2);

    const ch = accessCharacter(master.id, approved).character;
    expect(ch.status).toBe("approved");
    expect(ch.ruleset_version_id).toBe(v1.id);
    const check = checkAgainstCurrentRules(master.id, approved);
    expect(check.version).toBe(2);
    expect(check.issues.some((i) => i.rule === "attributes")).toBe(true);

    const draft = createCharacter(player.id, campaignId);
    expectError(() => saveCharacter(player.id, draft, validSheet()), "invalid"); // INT 3 > 2
  });

  it("salvar regras idênticas não cria nova versão", () => {
    const v1 = currentRuleset(campaignId);
    expect(saveRuleset(master.id, campaignId, v1.config).version).toBe(1);
  });

  it("visibilidade de fichas entre jogadores depende da configuração", () => {
    joinByInvite(other.id, requireMaster(master.id, campaignId).invite_code);
    const id = createCharacter(player.id, campaignId);
    submitCharacter(player.id, id, validSheet());
    reviewCharacter(master.id, id, "approve", "");
    expectError(() => accessCharacter(other.id, id), "not_found");
    expect(listCharacters(other.id, campaignId)).toHaveLength(0);

    const c = requireMaster(master.id, campaignId);
    updateCampaign(master.id, campaignId, { name: c.name }, { ...c.settings, playersSeeApprovedSheets: true });
    expect(accessCharacter(other.id, id).canEdit).toBe(false);
    expect(listCharacters(other.id, campaignId)).toHaveLength(1);
    expectError(() => saveCharacter(other.id, id, validSheet()), "forbidden");
  });

  it("respeita o limite de fichas por jogador e a permissão de criar", () => {
    createCharacter(player.id, campaignId);
    createCharacter(player.id, campaignId);
    expectError(() => createCharacter(player.id, campaignId), "invalid");
    // O mestre pode criar para o jogador mesmo acima do limite.
    expect(createCharacter(master.id, campaignId, player.id)).toBeTruthy();
  });

  it("jogador só exclui rascunho nunca enviado", () => {
    const id = createCharacter(player.id, campaignId);
    submitCharacter(player.id, id, validSheet());
    expectError(() => deleteCharacter(player.id, id), "forbidden");
    deleteCharacter(master.id, id);
    expect(listCharacters(master.id, campaignId)).toHaveLength(0);
  });
});

describe("imagens", () => {
  it("detecta o formato pelo conteúdo", () => {
    expect(sniffImage(PNG)?.mime).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });

  it("envia, substitui e remove a imagem; arquivos antigos são apagados", () => {
    const id = createCharacter(player.id, campaignId);
    setCharacterImage(player.id, id, PNG);
    const first = accessCharacter(player.id, id).character.image_upload_id!;
    const { row } = readUpload(player.id, first);
    setCharacterImage(player.id, id, PNG);
    expectError(() => readUpload(player.id, first), "not_found");
    expect(fs.existsSync(`${process.env.UPLOAD_DIR}/${row.file_name}`)).toBe(false);

    const second = accessCharacter(player.id, id).character.image_upload_id!;
    expectError(() => readUpload(other.id, second), "not_found");
    setCharacterImage(player.id, id, null);
    expect(accessCharacter(player.id, id).character.image_upload_id).toBeNull();
  });

  it("recusa arquivos que não são imagem", () => {
    const id = createCharacter(player.id, campaignId);
    expectError(() => setCharacterImage(player.id, id, new TextEncoder().encode("não sou imagem")), "invalid");
  });
});
