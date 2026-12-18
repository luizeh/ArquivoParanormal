# Arquivo Paranormal — Análise e Arquitetura

## 1. Auditoria do C.R.I.S. (dezembro/2026)

O site é uma SPA (Vue). A análise foi feita sobre o bundle público (`/assets/*.js`).

### Rotas relevantes encontradas
| Rota C.R.I.S. | Função | Neste projeto |
|---|---|---|
| `/campanhas`, `/criar-campanha` | Lista e criação de campanhas | **Mantido** |
| `/campanha/:id` | Página da campanha (Agentes, Jogadores, Combates, Mesa Virtual, Escudo do Mestre) | **Mantido** sem Combates/Mesa Virtual |
| `/campanha/entrar/:id` | Entrar por link de convite | **Mantido** |
| `/campanha/adicionar-agente/:id` | Vincular ficha à campanha | **Mantido** (fichas nascem dentro da campanha) |
| `/agentes`, `/agente/:id` | Lista e ficha do personagem | **Mantido** |
| `/homebrews/*` | Itens, rituais, poderes e ameaças customizados | Substituído pelas **Regras de criação** por campanha |
| `/agente/stream/*`, mesa virtual, combate, ameaças, blog | Jogabilidade/transmissão | **Fora do escopo** |

### Formulário de criação do C.R.I.S.
Stepper em 4 etapas: **Atributos → Origem → Classe → Toques Finais**.
- Atributos: AGI, FOR, INT, PRE, VIG.
- Origem: concede duas perícias treinadas e um poder de origem.
- Classe: Combatente/Especialista/Ocultista ou "Mundano" (pessoa comum, sem classe).
- Toques finais: nome do personagem, nome do jogador, aparência, personalidade, histórico, objetivo ("Por que ele faz parte da Ordem?").

Ficha: perícias com grau (0 / +5 Treinado / +10 Veterano / +15 Expert), habilidades, poderes paranormais, rituais, inventário (itens operacionais/paranormais/amaldiçoados), anotações, PV/SAN/PE.

O C.R.I.S. **não** possui regras de criação configuráveis por campanha nem fluxo de aprovação — são as duas adições centrais deste projeto.

## 2. Identidade visual
Escura e minimalista:
- Fundo `#000` / `#08090c`; superfícies `#0e1014` / `#15181e`; bordas `#ffffff1a`.
- Texto `#fff`, secundário `#a2a8b4`, apagado `#767d8b`.
- Estados: sucesso `#34d399`, perigo `#fb7185`; destaques categóricos `#60a5fa`, `#22d3ee`, `#a78bfa`.
- Tipografia: **Inter** (texto) e **Plus Jakarta Sans** (títulos).
- Raios 0.75rem / 1.25rem (cards); sombra `0 1px 2px #0006, 0 12px 40px -20px #000000b3`.
- Easing `cubic-bezier(.22,1,.36,1)`, transições curtas.

## 3. Stack
O diretório estava vazio; a stack foi escolhida para ter poucas dependências e rodar em qualquer máquina com Node 22.5+.

| Camada | Escolha | Motivo |
|---|---|---|
| App | Next.js 16 (App Router) + TypeScript | Frontend e backend no mesmo projeto; Server Actions com validação real no servidor |
| Banco | SQLite relacional via `node:sqlite` (nativo do Node) | Sem dependência nativa para compilar, arquivo único persistente em `data/`, fácil de fazer backup |
| Validação | Zod 4 | Mesmo esquema no cliente e no servidor |
| Estilo | Tailwind CSS 4 | Tokens visuais em `globals.css` |
| Senhas | `scrypt` (node:crypto) | Sem dependências externas |
| Testes | Vitest | Motor de regras, permissões e fluxo de aprovação |

## 4. Modelo de dados
```
users(id, email, name, password_hash, created_at)
sessions(token_hash, user_id, expires_at)
campaigns(id, owner_id, name, description, setting, story, system, general_info,
          cover_upload_id, invite_code, settings JSON, current_ruleset_id, ...)
campaign_members(campaign_id, user_id, role: master|player, joined_at)
ruleset_versions(id, campaign_id, version, config JSON, created_by, created_at)   -- imutável
characters(id, campaign_id, owner_id, name, status, sheet JSON, image_upload_id,
           ruleset_version_id, approved_revision_id, changed_after_approval, ...)
character_revisions(id, character_id, number, sheet JSON, actor_id, reason, created_at)
character_events(id, character_id, actor_id, kind, message, revision_id, created_at)
lore_entries(id, campaign_id, category, title, summary, content, visibility, upload_id, ...)
uploads(id, campaign_id, uploader_id, mime, size, file_name, created_at)
```

### Versionamento das regras
- Cada vez que o mestre salva as regras, uma **nova versão imutável** é criada.
- Fichas em criação (rascunho, correção solicitada, reprovada) usam sempre a versão **atual**.
- Ao ser enviada, a ficha **fixa** a versão usada. Fichas aprovadas nunca são invalidadas por uma mudança posterior das regras.
- O mestre pode verificar qualquer ficha contra as regras atuais e decidir se pede ajustes.

## 5. Motor de regras (`src/lib/rules`)
Código puro, executado **no navegador** (orientação em tempo real) e **no servidor** (bloqueio real).

- `validationEnabled` é o interruptor geral "Validar criação de personagens".
- Cada grupo (atributos, NEX, origem, classe, perícias, PV/PE/SAN, habilidades, inventário, campos obrigatórios, restrições) tem seu próprio `enabled`.
- Cada problema encontrado tem um `blocking`:
  - `always`: impede até salvar o rascunho (ex.: ultrapassar o orçamento de pontos).
  - `submit`: impede só o envio (ex.: pontos ainda não distribuídos, campo obrigatório vazio).
- As validações técnicas (tipos, tamanhos, limites absolutos, perícias existentes) **nunca** são desativadas.
- O mestre não é bloqueado: vê os mesmos avisos e decide.

## 6. Fluxo da ficha
```
rascunho ──enviar──▶ pendente ──aprovar──▶ aprovada
   ▲                   │  │                    │
   │      solicitar alterações / reprovar      │ jogador edita
   └──── correção / reprovada ◀───┘            ▼
                                   pendente (com diff desde a aprovação)
```
- Depois do primeiro envio, todo salvamento gera uma revisão; o histórico mostra o diff entre revisões.
- Se o jogador editar uma ficha aprovada, ela volta para pendente com a marca "alterada após aprovação" e o diff contra a versão aprovada. Exceção: mudar só as anotações pessoais é registrado no histórico, mas não volta a ficha para aprovação.

## 7. Permissões
| Ação | Mestre | Jogador | Não membro |
|---|---|---|---|
| Ver campanha, jogadores, universo público | ✓ | ✓ | ✗ |
| Universo privado | ✓ | ✗ | ✗ |
| Regras de criação | editar | ler | ✗ |
| Própria ficha | ✓ | editar | ✗ |
| Fichas de outros | ✓ | só aprovadas, se o mestre liberar | ✗ |
| Aprovar/reprovar, gerenciar jogadores | ✓ | ✗ | ✗ |

## 8. Fora do escopo
Mesa virtual, tokens, mapas, combate, iniciativa, dados, voz e transmissão.
