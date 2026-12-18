# Arquivo Paranormal

Gerenciador de campanhas e fichas de **Ordem Paranormal**, com criação guiada de personagens e **regras de criação configuráveis por campanha**. Inspirado na parte de fichas e campanhas do C.R.I.S., com visual escuro e minimalista.

Feito por [luizeh](https://github.com/luizeh).

Não inclui mesa virtual, mapas, combate, dados nem chat: a jogatina acontece fora (Roblox).

A análise do C.R.I.S. e as decisões de arquitetura estão em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Requisitos
- Node.js 22.13 ou mais recente (usa o SQLite nativo do Node, `node:sqlite`)

## Rodando
```bash
npm install
npm run dev          # http://localhost:3000
```
Para produção:
```bash
npm run build
npm start            # porta 3000; use -p para trocar
```
O banco fica em `data/app.db` e as imagens em `data/uploads/`. **Faça backup da pasta `data/`**: ela contém tudo.

### Variáveis de ambiente (opcionais)
| Variável | Padrão | Uso |
|---|---|---|
| `DATABASE_PATH` | `data/app.db` | Arquivo do banco SQLite |
| `UPLOAD_DIR` | `data/uploads` | Pasta das imagens |
| `INSECURE_COOKIES` | — | `1` para permitir login por HTTP sem TLS em produção (ex.: rede local). Na internet, use HTTPS e não defina. |

### Hospedagem
É preciso um servidor com **disco persistente** (VPS, Railway, Fly.io com volume, um PC em casa etc.), porque o banco e as imagens são arquivos locais. Plataformas serverless sem disco persistente não servem sem trocar o banco e o armazenamento.

## Como usar
1. Crie uma conta e uma campanha (com o modelo de Ordem Paranormal ou do zero).
2. Em **Regras de criação**, ajuste pontos de atributo, NEX, origens, classes, trilhas, perícias, limites, campos obrigatórios, restrições e orientações. Cada regra pode ser ligada ou desligada, e existe o interruptor geral **Validar criação de personagens**.
3. Em **Jogadores**, copie o link de convite ou adicione alguém por e-mail.
4. Os jogadores criam a ficha pelo formulário em etapas, salvam rascunho e enviam para aprovação.
5. Em **Fichas**, o mestre aprova, pede alterações ou reprova (com motivo). Mudanças feitas depois da aprovação voltam para análise, com o diff do que mudou. O histórico completo fica em cada ficha.
6. Em **Universo**, registre locais, organizações, NPCs, acontecimentos e anotações, cada um público ou privado.
7. **Mesa de dados** (botão no topo da campanha): dados 3D com física, resultado sorteado no servidor. Arquitetura e próximos passos em [docs/DADOS-3D.md](docs/DADOS-3D.md).

### Importar do C.R.I.S.
Em **Campanhas → Importar do C.R.I.S.** há o passo a passo. Resumo:

1. Abra crisordemparanormal.com logado, aperte F12 → **Console**, cole o conteúdo de [public/exportar-cris.js](public/exportar-cris.js) (o botão "Copiar script" da página copia para você) e aperte Enter. O script só lê os seus dados com o seu próprio login e baixa um `cris-exportacao-AAAA-MM-DD.json`.
2. Envie esse arquivo na página de importação, escolha a campanha e clique em importar.

O que acontece: é criada uma campanha nova (você como mestre) com regras do modelo Ordem Paranormal, PV/PE/SAN em modo manual para manter os valores originais, e com origens/classes/perícias que só existiam nas fichas acrescentadas. As fichas entram aprovadas e no seu nome; vincule-as aos jogadores na aba Fichas depois de convidá-los. O texto do editor do C.R.I.S. vira texto simples. Detalhes de armas e rituais (dano, execução, alcance…) vão para a descrição do item. O C.R.I.S. não guarda trilha nem idade, então esses campos ficam em branco. Ataques e valores atuais de PV/PE/SAN não são importados. As imagens são copiadas do armazenamento do Firebase enquanto ele estiver no ar.

## Testes
```bash
npm test             # motor de regras, permissões, fluxo de aprovação, versionamento, uploads (Vitest)
npm run test:e2e     # fluxo completo no navegador (Playwright + Edge instalado; precisa de `npm run build` antes)
```
Para rodar o e2e com o Chrome: `PW_CHANNEL=chrome npm run test:e2e`.

## Estrutura
```
src/lib/rules/     motor de regras (roda no navegador e no servidor)
src/server/        banco, autenticação, permissões e serviços
src/app/           páginas e Server Actions (Next.js App Router)
src/components/    interface: editor da ficha, editor de regras, componentes visuais
tests/             testes unitários/integrados e e2e
```
