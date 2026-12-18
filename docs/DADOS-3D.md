# Mesa de dados 3D — arquitetura

Estado: **pronta**. Mesa 3D com os 7 dados, física, resultado oficial, sala online compartilhada por campanha, rolagens secretas do mestre, histórico salvo, testes pela ficha e aparência por jogador.

## Princípio central: o servidor decide e simula; o navegador só reproduz

```
 navegador                         servidor (Node)
 ─────────                         ───────────────
 [Lançar 2d20+1] ──── pedido ────▶ 1. confere se é participante da campanha
                                   2. sorteia os valores com crypto.randomInt
                                   3. simula o lançamento com física real (Rapier)
                                   4. vê qual face parou para cima em cada dado
                                   5. calcula a rotação de simetria que põe o número
                                      sorteado nessa face
 reproduz a trajetória ◀── trajetória gravada + resultado + sons de impacto
 (Three.js), toca os sons,
 mostra o resultado
```

Por que assim:

- **Ninguém manipula o resultado.** O número sai de `crypto.randomInt` no servidor. O navegador não roda física nenhuma: recebe uma trajetória pronta e não tem o que alterar.
- **Todos veem exatamente a mesma animação:** a mesma trajetória vai para todos. Não depende de a física dar igual em computadores diferentes, o que não é garantido.
- **A face de cima bate com o resultado sem trapaça visual.** A física roda livre. No fim, o modelo do dado é girado por uma *simetria do próprio poliedro*, que leva a face sorteada para onde a física parou. Como a simetria não muda a silhueta, a animação continua fisicamente correta. Há testes que conferem que, para todos os dados, a face com o número oficial termina apontando para cima.
- **Carregamento leve:** o navegador não baixa o motor de física (cerca de 2 MB de WebAssembly).

### Medições da simulação (média de 12 lançamentos)

| Lançamento | CPU no servidor | Duração | Dados enviados | Dados inclinados |
|---|---|---|---|---|
| 1d20 | ~40 ms | 2,2 s | 6 KB | 0 |
| 3d20 | ~18 ms | 2,4 s | 17 KB | 0 |
| d4+d6+d8+d10+d12 | ~28 ms | 2,8 s | 22 KB | 0 |
| 20d20 (máximo) | ~90 ms | 3,6 s | 104 KB | 0 |

Quando um dado para apoiado em outro, a simulação dá um "toque" leve nele, como alguém ajeitando a mesa, e continua. Nenhum dado fica inclinado e nenhum sai da mesa.

## Tecnologias escolhidas

| Parte | Escolha | Motivo |
|---|---|---|
| Renderização | **Three.js** direto, sem React Three Fiber | A cena é um único objeto controlado por código e o React só cuida dos controles em volta. Uma dependência a menos, e menos risco de incompatibilidade com o React 19.3 deste projeto. |
| Física | **Rapier** (`@dimforge/rapier3d-compat`), no servidor | Mais estável que o cannon-es no repouso dos dados e com detecção contínua de colisão (dado rápido não atravessa a parede). Colisores de casco convexo arredondado. |
| Tempo real | **Server-Sent Events + ações no servidor** | Ver abaixo. |
| Áudio | Web Audio sintetizado | Sem arquivos de som. Feltro, madeira e dado contra dado, com variação para resina, metal e vidro. |

### WebSockets × Server-Sent Events

O pedido preferia WebSockets. Esta versão do Next.js **não aceita WebSocket nas rotas**: a documentação do pacote diz que "WebSocket upgrades are unsupported". Para usar WebSocket seria preciso trocar o `next start` por um servidor próprio.

Por isso foi usado **SSE** (`EventSource`), um canal do servidor para o navegador que fica aberto, e enviar as ações (lançar, entrar na sala) como requisições comuns. Para esta sala dá no mesmo, porque o tráfego em tempo real só vai do servidor para os jogadores. O SSE reconecta sozinho e passa por qualquer proxy.

Se um dia for preciso WebSocket, dá para trocar por um servidor próprio. A lógica da sala (`room.ts`) não muda.

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/dice/defs.ts` | Poliedros dos dados, numeração (faces opostas somam como nos dados reais), face de cima, rotação de simetria. Compartilhado entre servidor e navegador. |
| `src/lib/dice/roll.ts` | Formato do pedido (validação com Zod), limites, formato da trajetória e do resultado. |
| `src/server/dice/physics.ts` | Mesa e dados no Rapier, lançamento aleatório, gravação da trajetória e dos impactos. |
| `src/server/dice/rolls.ts` | Rolagem oficial: permissão, limite de frequência, sorteio, simulação e ajuste da face. |
| `src/components/dice/die-mesh.ts` | Modelos 3D: corpo chanfrado com normais suaves (aresta arredondada de dado de resina) e números como decalques nítidos, a partir de um atlas de glifos. |
| `src/components/dice/table-scene.ts` | Cena: mesa (feltro, borda de madeira, profundidade), luzes, sombras, reflexos, câmera, reprodução, destaque do resultado. Só desenha quando algo muda. |
| `src/components/dice/styles.ts` | 9 estilos: Abissal, Ritual, Maré (translúcido), Sangue, Pérola, Ônix, Esmeralda, Cristal, Prata. |
| `src/components/dice/sound.ts` | Sons de impacto, com limite de vozes simultâneas. |
| `src/components/dice/dice-room.tsx` | Tela da mesa: conexão ao vivo, quem está na sala, "rolar como", testes pela ficha, secreta/pública, aparência, resultado e histórico. |
| `src/app/mesa/[id]/` | Página em tela cheia, só para participantes da campanha. |
| `src/server/dice/room.ts` | Salas em memória: conexões, presença e entrega filtrada por conexão. |
| `src/app/api/mesa/[id]/eventos/route.ts` | Canal ao vivo (SSE): histórico inicial, presença e rolagens. |

### Detalhes dos dados

- **D4:** lido pelo vértice de cima. Cada face mostra, junto de cada canto, o número daquele vértice, como nos d4 reais.
- **D6, D8, D12, D20:** faces opostas somam 7, 9, 13 e 21.
- **D10:** trapezoedro pentagonal com faces planas, de 0 a 9 (o 0 vale 10 quando o d10 é rolado sozinho).
- **D100:** dois dados físicos, um de dezenas (00–90) e um d10 (0–9). 00 + 0 = 100.
- 6 e 9 sublinhados. Números na fonte da plataforma.

## Sala compartilhada

- **Uma sala por campanha.** Todo participante que abre a mesa entra na mesma sala. Cada aba mantém um canal ao vivo (`/api/mesa/[id]/eventos`, Server-Sent Events). A lista de quem está na sala aparece no canto da mesa.
- **Mesma animação para todos.** A rolagem, com a trajetória gravada, é enviada a todas as conexões. Todos veem os mesmos dados, no mesmo movimento, com o mesmo resultado, o nome do jogador e o personagem.
- **Rolagem secreta do mestre.** O mestre rola em segredo por padrão e pode trocar para pública antes de cada lançamento. A filtragem é feita no servidor, conexão por conexão (`src/server/dice/room.ts`): a rolagem secreta só é escrita no canal do próprio mestre, e os navegadores dos jogadores não recebem nada dela. O histórico segue a mesma regra. Jogadores não conseguem rolar em segredo: o servidor ignora o pedido.
- **Histórico salvo** (tabela `dice_rolls`): jogador, personagem, dados, valores, modificador, total e horário, agrupado por dia. O público é de todos; o mestre tem também a aba "Secretas". Quem entra ou recarrega recebe o histórico.
- **Testes pela ficha.** Em "Rolar como", o jogador escolhe um dos próprios personagens (o mestre, qualquer personagem da campanha). Aparecem os atributos e as perícias. O servidor monta a rolagem a partir da **ficha salva**: tantos d20 quanto o atributo, fica com o maior (atributo 0: 2d20, fica com o menor), mais +5, +10 ou +15 pelo grau da perícia, mais o modificador.
- **Aparência por jogador.** Os 9 modelos, ou cores próprias de corpo e números. Fica salva na conta, e os outros veem seus dados nas suas cores.
- **Duas rolagens ao mesmo tempo:** a mais recente substitui a anterior na mesa (cada lançamento é simulado separadamente). As duas entram no histórico.
- Quem é removido da campanha é desconectado da sala na rolagem seguinte.

## Limitações conhecidas

- A sala fica na memória de um único processo do servidor (o SQLite já exige um só processo). Se um dia o sistema rodar em várias instâncias, o aviso das rolagens precisará passar por um serviço como o Redis.
- Os testes automáticos rodam com WebGL por software (sem placa de vídeo). O desempenho em placas fracas reais ainda não foi medido.
- Os sons foram gerados mas não ouvidos nos testes automáticos. O volume e o timbre podem precisar de ajuste no ouvido.
