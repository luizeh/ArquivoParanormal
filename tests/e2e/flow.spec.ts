import { expect, test, type Browser, type Page } from "@playwright/test";

// PNG 1x1 válido.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const stamp = Date.now();

async function register(browser: Browser, name: string, url = "/cadastro"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.getByLabel("Seu nome").fill(name);
  await page.getByLabel("E-mail").fill(`${name.toLowerCase()}-${stamp}@teste.local`);
  await page.getByLabel("Senha", { exact: true }).fill("senha-de-teste-1");
  await page.getByLabel("Confirme a senha").fill("senha-de-teste-1");
  await page.getByRole("button", { name: "Criar conta" }).click();
  return page;
}

test("fluxo completo: campanha, regras, criação guiada, aprovação e alteração pós-aprovação", async ({ browser }) => {
  // --- Mestre cria a campanha e ajusta as regras ------------------------------
  const master = await register(browser, "Mestre");
  await expect(master).toHaveURL(/\/campanhas$/);
  await master.getByRole("link", { name: "Nova campanha" }).click();
  await master.getByLabel("Nome *").fill("Campanha 2072");
  await master.getByLabel("Ambientação").fill("Ano de 2072.");
  await master.getByRole("button", { name: "Criar campanha" }).click();
  await expect(master).toHaveURL(/\/campanhas\/[0-9a-f-]{36}$/);
  const campaignUrl = master.url();

  await master.goto(`${campaignUrl}/regras`);
  const guidance = "Distribua exatamente a quantidade de pontos definida pelo mestre.";
  await master.locator("#atributos textarea").fill(guidance);
  await master.getByRole("button", { name: "Salvar regras" }).click();
  await expect(master.getByText("Regras salvas como versão 2.")).toBeVisible();

  await master.goto(`${campaignUrl}/jogadores`);
  const invite = await master.getByLabel("Link de convite").first().inputValue();
  expect(invite).toContain("/convite/");

  // --- Jogador entra pelo convite ----------------------------------------------
  const playerPage = await (await browser.newContext()).newPage();
  await playerPage.goto(invite);
  await expect(playerPage).toHaveURL(/\/entrar\?next=/);
  await playerPage.getByRole("link", { name: "Cadastre-se" }).click();
  await playerPage.getByLabel("Seu nome").fill("Jogador");
  await playerPage.getByLabel("E-mail").fill(`jogador-${stamp}@teste.local`);
  await playerPage.getByLabel("Senha", { exact: true }).fill("senha-de-teste-2");
  await playerPage.getByLabel("Confirme a senha").fill("senha-de-teste-2");
  await playerPage.getByRole("button", { name: "Criar conta" }).click();
  await expect(playerPage).toHaveURL(/\/convite\//);
  await playerPage.getByRole("button", { name: "Entrar como jogador" }).click();
  await expect(playerPage).toHaveURL(campaignUrl);
  const p = playerPage;

  // Jogador não acessa áreas do mestre.
  await p.goto(`${campaignUrl}/configuracoes`);
  await expect(p.getByText("Nada encontrado aqui")).toBeVisible();
  await p.goto(`${campaignUrl}/regras`);
  await expect(p.getByText("Regras da campanha · versão 2")).toBeVisible();
  await expect(p.getByRole("button", { name: "Salvar regras" })).toHaveCount(0);

  // --- Criação guiada ------------------------------------------------------------
  await p.goto(campaignUrl);
  await p.getByRole("button", { name: "Criar personagem" }).click();
  await expect(p).toHaveURL(/\/fichas\/[0-9a-f-]{36}\/editar$/);
  const characterUrl = p.url().replace(/\/editar$/, "");

  await p.getByLabel("Nome do personagem *").fill("Ismael Saldanha");
  await p.getByLabel("Idade").fill("32");
  await p.locator('input[type="file"]').setInputFiles({ name: "ismael.png", mimeType: "image/png", buffer: PNG });
  await expect(p.getByRole("button", { name: "Substituir" })).toBeVisible();

  await p.getByRole("button", { name: /Próximo: Atributos/ }).click();
  await expect(p.getByText(guidance)).toBeVisible();
  const remaining = p.getByText("Pontos restantes").locator("..");
  await expect(remaining).toContainText("4");

  const up = (name: string) => p.getByRole("button", { name: `Aumentar ${name}` });
  await up("Intelecto").click();
  await up("Intelecto").click();
  await expect(remaining).toContainText("2");
  await up("Intelecto").click(); // INT 3 → máximo é 3
  await expect(p.getByTestId("editor-toast")).toContainText("O máximo permitido para INT é 3.");
  await up("Presença").click();
  await up("Presença").click();
  await expect(remaining).toContainText("0");
  await up("Agilidade").click(); // sem pontos
  await expect(p.getByTestId("editor-toast")).toContainText("não tem mais pontos");

  await p.getByRole("button", { name: /Próximo: Origem/ }).click();
  await p.getByRole("button", { name: /Acadêmico/ }).click();
  await p.getByRole("button", { name: /Próximo: Classe/ }).click();
  await p.getByRole("button", { name: /^Especialista/ }).click();
  await expect(p.getByText("Vida (PV)")).toBeVisible();

  await p.getByRole("button", { name: /Próximo: Perícias/ }).click();
  for (const s of ["Medicina", "Tecnologia", "Percepção", "Atualidades", "Intuição", "Diplomacia", "Vontade", "Pilotagem", "Crime", "Ocultismo"])
    await p.getByRole("checkbox", { name: s }).check();
  await p.getByRole("checkbox", { name: "Furtividade" }).click();
  await expect(p.getByTestId("editor-toast")).toContainText("Você já escolheu todas as 10 perícias livres");
  await expect(p.getByRole("checkbox", { name: "Furtividade" })).not.toBeChecked();

  await p.getByRole("button", { name: /Revisão/ }).first().click();
  await expect(p.getByText("Tudo certo!")).toBeVisible();
  await p.getByRole("button", { name: "Enviar para aprovação" }).click();
  await expect(p).toHaveURL(characterUrl);
  await expect(p.getByText("Aguardando aprovação").first()).toBeVisible();

  // --- Mestre aprova -----------------------------------------------------------------
  await master.goto(`${campaignUrl}/fichas`);
  await master.getByRole("link", { name: /Ismael Saldanha/ }).click();
  await expect(master.getByText("Cumpre todas as regras da versão 2.")).toBeVisible();
  await master.getByRole("button", { name: "Aprovar" }).click();
  await expect(master.getByText("Ficha aprovada.")).toBeVisible();

  // --- Jogador altera a ficha aprovada: volta para aprovação com diff ------------------
  await p.goto(`${characterUrl}/editar`);
  await expect(p.getByText("Ficha aprovada", { exact: true })).toBeVisible();
  await p.getByLabel("Idade").fill("33");
  await p.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(p.getByTestId("editor-toast")).toContainText("voltou para aprovação");

  await master.goto(characterUrl);
  await expect(master.getByText("Alterada após aprovação").first()).toBeVisible();
  const diff = master.locator(".card").filter({ hasText: "Comparado com a versão aprovada." });
  await expect(diff).toContainText("Idade");
  await master.goto(`${characterUrl}/historico`);
  await expect(master.getByText("Alterada após aprovação").first()).toBeVisible();
  await expect(master.locator("li").filter({ hasText: /^Aprovada/ })).toHaveCount(1);
  await expect(master.locator("li").filter({ hasText: /^Enviada para aprovação/ })).toHaveCount(1);
});

test("importação de uma exportação do C.R.I.S.", async ({ browser, request }) => {
  const script = await request.get("/exportar-cris.js");
  expect(script.ok()).toBe(true);
  expect(await script.text()).toContain("firestore.googleapis.com");

  const page = await register(browser, "Importador");
  await expect(page).toHaveURL(/\/campanhas$/);
  await page.getByRole("link", { name: "Importar do C.R.I.S." }).first().click();

  const exportFile = {
    source: "cris",
    campaigns: [
      {
        id: "c1",
        name: "Mesa Importada",
        description: "<p>Campanha de teste</p>",
        characters: [
          {
            id: "x1",
            name: "Agente Importado",
            player: "Fulano",
            nex: "10%",
            className: "Especialista",
            backgroundName: "Acadêmico",
            attributes: { str: 1, dex: 1, int: 3, con: 1, pre: 2 },
            maxPv: 20,
            maxPe: 8,
            maxSan: 20,
            skills: [{ name: "Percepção", attribute: "PRE", trainingDegree: "5", description: "<p>…</p>" }],
            description: { history: "<p>História de teste</p>" },
          },
        ],
      },
    ],
    ownCharacters: [],
  };
  await page.getByTestId("cris-file").setInputFiles({ name: "cris.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(exportFile)) });
  await expect(page.getByText("Mesa Importada")).toBeVisible();
  await expect(page.getByText("Agente Importado")).toBeVisible();
  await page.getByRole("button", { name: "Importar como nova campanha" }).click();
  await expect(page.getByText("1 ficha(s) importada(s)")).toBeVisible();

  await page.getByRole("link", { name: "Abrir campanha" }).click();
  await expect(page).toHaveURL(/\/campanhas\/[0-9a-f-]{36}$/);
  await page.goto(`${page.url()}/fichas`);
  await page.getByText("Agente Importado").first().click();
  await expect(page).toHaveURL(/\/fichas\/[0-9a-f-]{36}$/);
  await expect(page.getByText("História de teste")).toBeVisible();
});

test("mesa de dados multijogador: todos veem as rolagens públicas; a secreta do mestre não sai do mestre", async ({ browser }) => {
  test.setTimeout(180_000);
  const master = await register(browser, "Mesmestre");
  await expect(master).toHaveURL(/\/campanhas$/);
  await master.getByRole("link", { name: "Nova campanha" }).click();
  await master.getByLabel("Nome *").fill("Mesa compartilhada");
  await master.getByRole("button", { name: "Criar campanha" }).click();
  await expect(master).toHaveURL(/\/campanhas\/[0-9a-f-]{36}$/);
  const campaignUrl = master.url();
  const mesa = campaignUrl.replace("/campanhas/", "/mesa/");
  await master.goto(`${campaignUrl}/jogadores`);
  const invite = await master.getByLabel("Link de convite").first().inputValue();

  const join = async (name: string) => {
    const p = await register(browser, name);
    await expect(p).toHaveURL(/\/campanhas$/);
    await p.goto(invite);
    await p.getByRole("button", { name: "Entrar como jogador" }).click();
    await expect(p).toHaveURL(campaignUrl);
    return p;
  };
  const ana = await join("Ana");
  const bia = await join("Bia");

  for (const p of [master, ana, bia]) {
    await p.goto(mesa);
    await expect(p.getByText("Preparando a mesa")).toHaveCount(0, { timeout: 30_000 });
  }
  for (const p of [master, ana, bia]) {
    await expect(p.getByTestId("room-status")).toHaveText(/Ao vivo/);
    await expect(p.getByTestId("participants").locator(".chip")).toHaveCount(3);
  }

  const resultOf = async (p: Page) => {
    const r = p.getByTestId("dice-result");
    await expect(r).toHaveCSS("opacity", "1", { timeout: 30_000 });
    return { text: await r.innerText(), total: await p.getByTestId("dice-total").innerText() };
  };

  // Ana rola em público: os três veem o mesmo resultado.
  await ana.getByRole("button", { name: "Adicionar d6", exact: true }).click();
  await ana.getByRole("button", { name: "Lançar", exact: true }).click();
  const anaRoll = await resultOf(ana);
  for (const p of [master, bia]) {
    const seen = await resultOf(p);
    expect(seen.total).toBe(anaRoll.total);
    expect(seen.text).toContain("Ana");
  }

  // Mestre rola em segredo (padrão): só ele vê.
  await master.getByRole("button", { name: "Lançar em segredo" }).click();
  await expect(master.getByTestId("dice-result")).toContainText("Secreta", { timeout: 30_000 });
  await expect(master.getByTestId("dice-result")).toHaveCSS("opacity", "1", { timeout: 30_000 });
  await master.getByRole("button", { name: /Secretas \(1\)/ }).click();
  await expect(master.getByTestId("history-private").locator("li")).toHaveCount(1);
  await ana.waitForTimeout(3000);
  for (const p of [ana, bia]) {
    await expect(p.getByTestId("dice-result")).toContainText("Ana");
    await expect(p.getByTestId("history-public").locator("li")).toHaveCount(1);
    await expect(p.getByText("Secreta")).toHaveCount(0);
  }

  // Mestre muda para pública: todos veem.
  await master.getByRole("radio", { name: "Pública" }).click();
  await master.getByRole("button", { name: "Lançar", exact: true }).click();
  const masterRoll = await resultOf(master);
  for (const p of [ana, bia]) {
    await expect(p.getByTestId("dice-result")).toContainText("Mesmestre", { timeout: 30_000 });
    await expect(p.getByTestId("dice-total")).toHaveText(masterRoll.total);
    await expect(p.getByTestId("history-public").locator("li")).toHaveCount(2);
  }

  // Quem entra depois recebe o histórico público.
  await bia.reload();
  await expect(bia.getByTestId("history-public").locator("li")).toHaveCount(2, { timeout: 30_000 });
});
