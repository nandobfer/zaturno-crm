# Ferramentas sob demanda para agentes de IA (ZC-88)

Guia autossuficiente para entregar ferramentas **sob demanda** a um agente que usa a Vercel AI SDK (`ai` 7). Foi escrito
a partir do Agente Assistente do Zaturno, mas serve para qualquer agente e projeto, inclusive os que usam a
`@nandobfer/integracoes`. Para aplicar o padrão, não é preciso abrir o código do Zaturno: o núcleo genérico
(`src/lib/ai/dynamic-tools`, ~350 linhas, sem dependência do app) pode ser copiado como está, e as seções abaixo
descrevem cada contrato.

Resumo: o turno começa com um **núcleo pequeno** de ferramentas, mais um **catálogo de domínios em texto** e duas
**meta-ferramentas** (buscar e carregar). O modelo ativa só o que o pedido precisa. As regras de segurança continuam
fora do núcleo, na política do agente, que filtra **antes** de qualquer busca.

---

## 1. O problema

Um agente com catálogo grande envia **todas** as ferramentas, com os JSON Schemas, em **toda etapa** do laço
(`streamText` com `stopWhen`). No Agente Assistente do Zaturno, o admin enxergava 363 ferramentas do MCP em 27
domínios (configurações 115, campanhas 31, clientes 27, atendimento 23, agenda 16…), além de memórias, skills, tela e
MCPs externos. Cada etapa reenviava os schemas e cada turno convertia todos eles; os MCPs externos eram conectados antes
de o turno começar.

### Antes (produção, `assistant_messages`, 30 dias, todos os perfis)

| Métrica | p50 | p90 |
|---|---|---|
| Duração do turno | 29,5 s | 89,6 s |
| Tokens de entrada por turno | 488 mil | 1,48 milhão |
| Tokens de entrada por etapa (aprox.) | 145 mil | 221 mil |

- Turno **sem ferramenta** (49 turnos): 184 mil tokens de entrada no p50 (mínimo 77 mil) e 11,2 s no p50. É o custo
  fixo do catálogo antes de qualquer conversa.
- Maior turno: 6,9 milhões de tokens. 46 turnos interrompidos, com média de 93 s.

### Depois

Medição do roteiro da seção 9 nos modos `full` e `dynamic`, em produção depois do deploy: ver 9.3.

---

## 2. Arquitetura

```
política do agente (perfil, desligadas, servidores liberados)
        │  só o que a pessoa pode usar
        ▼
 ToolSet do turno = TODAS as permitidas (schema preguiçoso)  ◄── execução: sempre pelo wrapper do agente
        │
        ├── entradas de busca (nome, título, resumo, domínio, risco — sem schema)
        ▼
 controlador do turno (núcleo genérico)
   • núcleo fixo + carregadas (ordem de carga, só cresce no turno)
   • search / load (meta-ferramentas)
   • prepareStep → { activeTools, toolOrder }
   • snapshot() → conjunto para gravar (teto + LRU)
   • metrics() → contagens
        │
        ▼
 streamText({ tools: ToolSet, prepareStep })  — a SDK envia e aceita só as ativas da etapa
```

Peças:

| Peça | Onde (Zaturno) | O que faz |
|---|---|---|
| Tipos públicos | `src/lib/ai/dynamic-tools/types.ts` | `DynamicToolEntry`, `DynamicDomain`, `LoadedTool`, `DynamicToolsConfig`, resultados e métricas |
| Busca | `search.ts` | `searchTools` (fuse.js, tolerante a erro e acento; cada palavra conta e a frase inteira vale bônus) e `oneLineSummary` |
| Conjunto | `loaded-set.ts` | `revalidateLoaded`, `appendLoaded`, `markUsed`, `trimLru` (funções puras) |
| Controlador | `controller.ts` | `createDynamicToolsController`: estado do turno, meta-ferramentas, `prepareStep`, `snapshot`, métricas |
| Prompt | `prompt.ts` | `dynamicToolsPromptBlock`: o bloco de instruções (seção 4) |
| Cache de schema | `schema-cache.ts` | `cachedSchema(chave, converter)`: converte uma vez por processo |
| Ponte do agente | `src/features/assistant/server/dynamic-tools.ts` | núcleo do agente, entradas, catálogo de domínios, as meta-ferramentas no formato do agente, dica da tela |
| Turno | `src/features/assistant/server/runner.ts` | modo, `ToolSet`, `prepareStep`, métricas e gravação do conjunto |

### 2.1 Núcleo sempre presente

Ferramentas baratas e usadas em quase todo pedido, mais as duas meta-ferramentas. No Assistente: conta, empresas,
membros e filiais, documentação do app, memórias, skills (quando há alguma ligada) e tela — cerca de 15 na primeira
etapa, para qualquer perfil. Critério: **domínio sem dado de negócio ou sempre necessário**. Não ponha no núcleo um
domínio grande "porque é comum"; ele volta a pesar em toda etapa.

### 2.2 Catálogo compacto no prompt

Só os domínios em que a pessoa tem ferramentas, cada um com **id, rótulo, uma linha e a quantidade**. Nenhum schema
e nenhum nome de ferramenta. A ordem é fixa (no Zaturno, `MCP_DOMAINS`, depois os MCPs externos por slug). Os do
núcleo ficam de fora. Exemplo:

```
- clientes — Clientes: cadastro, busca, ficha, contatos e histórico dos clientes (27)
- mcp:erp — ERP: Pedidos do ERP (2)
```

### 2.3 `prepareStep` com `activeTools` e `toolOrder`

O `ToolSet` passado ao `streamText` contém **todas** as ferramentas permitidas; o `prepareStep` diz, a cada etapa,
quais estão ativas e em que ordem vão ao provedor:

```ts
const result = streamText({
    model, instructions, messages,
    tools: toolSet, // todas as permitidas, com schema preguiçoso
    prepareStep: () => {
        const step = controller.prepareStep()
        const active = step.activeTools.filter((name) => name in toolSet)
        return { activeTools: active, toolOrder: active }
    },
    stopWhen: isStepCount(25),
})
```

Comportamento confirmado na `ai@7.0.181`:

- a SDK filtra `tools` por `activeTools` e só envia essas ao provedor;
- a chamada do modelo é validada contra as **ativas da etapa**: chamar uma ferramenta não carregada vira
  `NoSuchToolError` (que lista só as ativas) e **não executa**. A carga é o único caminho, sem código extra;
- sem `toolOrder`, as ferramentas vão em **ordem alfabética**: uma carga cairia no meio da lista e quebraria o cache
  de prompt. Por isso `toolOrder` é sempre o núcleo seguido das carregadas na ordem de carga.

### 2.4 Schema preguiçoso e cache

`jsonSchema()` aceita uma função (`jsonSchema(() => schema)`): a conversão só acontece quando a ferramenta vai ao
provedor ou valida uma chamada. Com isso, as centenas de ferramentas inativas não são convertidas.

- A conversão continua pela **regra única** do projeto (no Zaturno, `toolJsonSchema`: Zod → JSON Schema de entrada,
  datas como `string`/`date-time`).
- Guarde por processo com uma chave que mude quando o schema muda: `app:<nome>` (só muda com deploy), `own:<nome>` e
  `mcp:<servidor>:<sincronização>:<nome>` para MCP externo.
- **Converta antes de ativar**, nunca dentro da SDK: o controlador recebe `canActivate(nome)`, que tenta a conversão. A
  que falha não entra (na carga vira indisponível, com log). Se a conversão falhasse dentro da SDK, a etapa inteira
  cairia. O núcleo é convertido no início do turno; no modo `full`, tudo, como antes.

### 2.5 Conjunto persistido por conversa e LRU

- Gravado na sessão (`assistant_sessions.loadedTools: [{ name, lastUsedAt }]`), na ordem de carga.
- No início de cada turno, é **revalidado** contra as ferramentas permitidas naquele turno (`revalidateLoaded`): a
  permissão retirada vale no turno seguinte, sem esperar o LRU.
- Dentro do turno, a lista **só cresce** (`appendLoaded`) e o uso atualiza `lastUsedAt` (`markUsed`), sem reordenar.
- No fim do turno — **inclusive com erro, interrupção ou tempo esgotado** —, `snapshot()` aplica o teto (40) pelo LRU
  (`trimLru`: sai o de uso mais antigo; empate, o carregado antes) e grava junto com o fechamento da sessão, no mesmo
  `updateOne`.
- Limite de **24 cargas por turno** (busca + carga), para que um modelo em laço não encha a lista.
- A sessão só roda um turno por vez (reivindicação atômica), então não há corrida na gravação.

---

## 3. Contrato das meta-ferramentas

Ambas são de **leitura**, sem permissão própria, ficam **sempre ligadas** e **nunca pedem confirmação** (não há
execução confirmada para buscar ou carregar): os dois interruptores ficam travados na tela, desligar ou ligar a
confirmação responde 400 (`ASSISTANT_TOOL_LOCKED`) e um ajuste gravado antes é ignorado no turno. Sem elas, o agente não alcança nada além do núcleo.

### `ferramentas_buscar`

| | |
|---|---|
| Entrada | `{ consulta: string (2–200), dominio?: string (2–80) }` |
| Saída | `{ encontradas: [{ nome, titulo, resumo, risco }], carregadas: string[], aviso?: string }` |
| Efeito | Os primeiros resultados (até 8 de no máximo 10) ficam **ativos a partir da próxima etapa** |
| Erros | Nenhum específico. Domínio desconhecido ou fora do perfil devolve lista vazia com o aviso "Nada encontrado…" |

Busca só entre as entradas recebidas (as permitidas). Nunca devolve schema nem exemplo de entrada. Para a busca já
carregar, economizando uma ida e volta ao modelo, use `autoLoadOnSearch > 0`.

### `ferramentas_carregar`

| | |
|---|---|
| Entrada | `{ nomes: string[] (1–20) }` |
| Saída | `{ carregadas: string[], indisponiveis: [{ nome, motivo }], aviso?: string }` |
| Efeito | Ativa os nomes válidos a partir da próxima etapa (as já ativas entram em `carregadas`) |
| Erros | Inexistente, desligada, fora do perfil, de servidor não liberado ou com schema quebrado: **todas** entram em `indisponiveis` com o mesmo motivo, "não encontrada ou indisponível para você". Limite do turno sem nenhuma carga possível: `TOOL_LOAD_LIMIT` |

---

## 4. Texto de prompt

O bloco entra no **fim das instruções** (estável entre turnos da mesma pessoa e empresa). Texto usado
(`dynamicToolsPromptBlock`), com os nomes das meta-ferramentas e a descrição do núcleo como parâmetros:

```
## Ferramentas sob demanda
Você começa só com as ferramentas gerais (conta, empresas, documentação do CRM, memórias, skills e a tela aberta). Para qualquer outra ação, chame ferramentas_buscar com o que a pessoa pediu, em poucas palavras e, se souber, com o domínio. As primeiras encontradas ficam disponíveis a partir da próxima etapa; depois, chame a ferramenta encontrada normalmente.
Use ferramentas_carregar só quando souber o nome exato de uma ferramenta já vista nesta conversa. Ferramentas carregadas continuam disponíveis nas próximas mensagens.
Não invente nomes de ferramentas. Se a busca não achar nada, tente outras palavras ou outro domínio antes de dizer que não é possível. Nunca diga à pessoa que está procurando ferramentas e não cite nomes de ferramentas na resposta.
Domínios disponíveis para esta pessoa:
- clientes — Clientes: cadastro, busca, ficha, contatos e histórico dos clientes (27)
- …
```

Dica da tela aberta (opcional): o domínio da tela (`/acme/clientes` → `clientes`) vai no **contexto do turno**, no fim
da mensagem da pessoa, e **nunca nas instruções**, para que trocar de página não invalide o cache:

```
Domínio da tela aberta: Clientes (clientes). Se o pedido for sobre esta tela, procure ferramentas nele primeiro.
```

Não pré-carregue o domínio da tela: um domínio grande (configurações tem 115) desfaria o ganho.

---

## 5. Regras de segurança

1. **Filtrar antes de buscar.** O controlador só recebe as entradas que a política do agente já liberou (perfil,
   desligadas pelo administrador, servidores externos liberados para os perfis da pessoa). Ele não tem como listar,
   revelar nem ativar o que não recebeu. Nunca passe o catálogo inteiro "e filtre na saída".
2. **Erro único.** A carga não distingue inexistente de proibida: a mesma lista, o mesmo motivo.
3. **Revalidação a cada turno.** O conjunto gravado é filtrado pelas permitidas do turno atual antes de qualquer etapa.
4. **A execução continua relendo a política.** Cada chamada passa pelo wrapper do agente (no Zaturno, `runAppTool`
   relê o perfil e a rota espelhada aplica 404, termos, 403 e escopo). Estar carregada não autoriza nada.
5. **Confirmação, segredos e auditoria não mudam.** As que pedem confirmação continuam gravando a ação pendente (as
   destrutivas sempre pedem); segredos continuam mascarados no passo; a auditoria continua com a origem do agente.
6. **A execução confirmada independe do conjunto carregado.** Ela resolve a ferramenta pelo catálogo completo e relê a
   política (no Zaturno, `POST /api/assistant/actions/{id}`).
7. **Nada técnico na tela.** Buscar e carregar aparecem só com um rótulo humano ("Procurando o recurso certo"); o
   conjunto carregado e as contagens ficam só no servidor (fora de DTO, stream e eventos).
8. **As meta-ferramentas não afrouxam a política.** Não exponha ao agente uma ferramenta que altere a própria lista de
   desligadas, as confirmações ou o modo de entrega (no Zaturno, `toolLoading` só se altera pela tela).

---

## 6. Cache de prompt

Nos provedores com cache por prefixo (Anthropic, OpenAI, Gemini, DeepSeek), as ferramentas ficam **antes** das
instruções e das mensagens. Logo:

- **Ordem estável**: núcleo fixo + carregadas na ordem de carga (`toolOrder` sempre explícito).
- **Lista que só cresce** dentro do turno: tirar uma ferramenta no meio do turno invalida o prefixo de novo.
- **Toda carga invalida o prefixo uma vez.** A busca carrega em lote (até 8) para reduzir o número de mudanças.
- **Persistir o conjunto entre turnos** estabiliza o prefixo da conversa: o turno seguinte começa com a mesma lista.
- **Instruções estáveis**: o catálogo de domínios depende só da pessoa e da empresa; data, hora e tela vão no
  contexto do turno, no fim da mensagem da pessoa.

---

## 7. MCPs externos com conexão sob demanda

- As ferramentas de servidores externos entram na busca pela **lista sincronizada no banco** (no Zaturno,
  `assistant_mcp_servers.tools`, atualizada ao testar o servidor), com o domínio `mcp:<slug>` e o nome do servidor como
  rótulo.
- A conexão **só abre na primeira chamada** a uma ferramenta daquele servidor: uma promessa por servidor no turno,
  reaproveitada nas chamadas seguintes, e `close()` no fim fecha só as abertas.
- Servidor fora do ar: a chamada devolve `MCP_UNAVAILABLE` (mensagem humana) e o turno segue; a falha vale para o turno
  inteiro (não tenta conectar de novo a cada chamada).
- Cancelamento: o sinal do turno ("Parar" ou teto) vai à conexão e à chamada. Depois do `close()` nada executa
  (`INTERRUPTED`), e uma conexão que só abre depois do fechamento é fechada na hora, sem receber a chamada.
- A liberação por perfil vale antes de tudo: servidor não liberado nem entra na lista do turno.
- No modo `full`, como antes: conecta em todos no início e deixa de fora o que falhar.

---

## 8. Armadilhas por provedor

| Situação | O que acontece | Tratamento |
|---|---|---|
| Histórico com chamada a ferramenta que não está ativa no turno atual | Ver a matriz em 8.1 | Se algum provedor recusar: reescrever, só no envio daquela etapa (`prepareStep` devolve `messages`), as chamadas a ferramentas inativas como texto resumido |
| `tools` vazio com `tool_use` no histórico | A Anthropic recusa ("must define tools") | O núcleo nunca é vazio (as meta-ferramentas estão sempre ativas) |
| Schema com tipo não representável (data, bigint) | A conversão lança dentro da SDK e derruba a etapa | Converter antes de ativar (`canActivate`) pela regra única |
| Ordem das ferramentas | A SDK ordena alfabeticamente o que não está em `toolOrder` | `toolOrder` explícito em toda etapa |
| Modelo chama ferramenta não carregada | `NoSuchToolError`, a chamada não executa e o erro volta ao modelo | O prompt manda buscar; a própria SDK recusa |

### 8.1 Matriz de provedores

Como verificar um provedor: continue, no modo `dynamic`, uma conversa que já tem chamadas a ferramentas que não estão
ativas no turno atual (por exemplo, uma conversa criada no modo `full` ou antes da mudança), com o provedor como
principal e sem reservas. Aceitou se o turno conclui; recusou se volta erro do provedor (o detalhe fica no log
`[assistant] falha no turno`).

A verificação precisa das chaves reais da central de IA, que só abrem no ambiente do app (fora dele, a chave de
criptografia local não abre as de produção). Por decisão do dono, ela roda **em produção, depois do deploy**, junto
com a medição da seção 9, nos provedores com chave: DeepSeek pelo Command Code, OpenCode Go, Gemini e Kado (OpenAI
compatível). Anthropic, DeepSeek direto, OpenAI e Vercel AI Gateway não têm chave ativa hoje e só entram quando
forem cadastrados.

| Provedor | Histórico com ferramenta inativa |
|---|---|
| Command Code (DeepSeek) | a verificar após o deploy |
| OpenCode Go | a verificar após o deploy |
| Gemini | a verificar após o deploy |
| Kado (OpenAI compatível) | a verificar após o deploy |
| Anthropic, DeepSeek, OpenAI, Vercel AI Gateway | sem chave ativa |

---

## 9. Métricas e como medir

### 9.1 O que se grava (só números)

Log Pino `[assistant] métricas do turno` e `assistant_messages.toolStats` (fora do DTO):

| Campo | Significado |
|---|---|
| `modo` | `dynamic` ou `full` |
| `etapas` | Etapas do laço no turno |
| `ferramentasPorEtapa` | Quantas ferramentas foram enviadas em cada etapa |
| `tokensEntradaPorEtapa` | Tokens de entrada de cada etapa (parte `finish-step` do `fullStream`) |
| `carregadasNoInicio` | Tamanho do conjunto revalidado no início do turno |
| `carregadasNoTurno` | Ferramentas novas ativadas no turno |
| `buscas` / `cargas` | Chamadas às meta-ferramentas |
| `descartadasNaRevalidacao` | Gravadas que saíram por permissão, desligamento ou schema |
| `chamadasMcpExterno` | Chamadas a ferramentas de MCP externo |

Nunca grave nomes de ferramentas, entradas ou saídas nas métricas.

### 9.2 Como medir

1. Troque o modo em Integrações › Agentes › Agente Assistente › Geral › Entrega das ferramentas.
2. Rode o roteiro abaixo **como admin**, numa conversa nova por modo, na mesma empresa.
3. Gere a tabela: `npx tsx scripts/assistant-tool-loading-report.ts --sessoes <id-full>,<id-dynamic>` (ou `--desde`/
   `--ate`; `--mongohost 127.0.0.1` fora do Docker). Turnos antigos, sem `toolStats`, aparecem como "antes".
4. Compare tokens de entrada por etapa e por turno, duração p50/p90, etapas e **turnos encerrados** (sem erro nem
   interrupção). Essa coluna não diz se o pedido foi atendido: um turno que termina com "não consegui" também conta.
5. Confira **cada pedido** nos dois modos pela tabela abaixo: resultado esperado, como verificar (inclusive a mutação
   no CRM e o arquivo gerado) e o observado em `full` e em `dynamic`. A **taxa de conclusão** é a fração de pedidos
   atendidos nessa tabela.
6. Meta: −60% de tokens por etapa, p50 menor e taxa de conclusão (passo 5) sem queda; a primeira etapa do admin com
   dezenas de ferramentas, não centenas.

Para que uma mutação do primeiro modo não valide o segundo:

- **Volte ao estado inicial entre os modos.** Antes de cada modo, anote o estado de partida (o horário atual do resumo
  matinal, que não pode ser 7h30; a ausência da tarefa, do compromisso e da campanha "Teste ZC-88") e, depois de
  rodar o primeiro modo, desfaça o que ele criou ou alterou (exclua a tarefa, o compromisso e a campanha e volte o
  resumo matinal ao horário anotado) antes de começar o segundo.
- **Exija evidência da execução medida.** Toda mutação feita pelo assistente grava auditoria com
  `origem = { canal: "assistente", sessaoId, ferramenta }`. Um pedido de escrita só conta como atendido se houver um
  evento de auditoria **novo**, com o `sessaoId` da conversa daquele modo, da empresa de teste, da entidade esperada e
  com horário depois do envio do pedido, e o registro criado ou alterado for o desse evento. Ver a tela com o valor
  certo não basta. O relatório em PDF conta pelo cartão na resposta daquele turno.
- **Como ler essa auditoria.** A tela de Auditoria filtra só pelo canal ("via Assistente") e não mostra a conversa;
  use o script de leitura (só lê o banco):
  1. `npx tsx scripts/assistant-audit-by-session.ts --conversas 5 --email <e-mail do admin>` lista as conversas mais
     recentes com id, título e horários: anote o id da conversa de cada modo (é o mesmo id do `--sessoes` do relatório).
  2. Anote o horário (com fuso) em que enviou cada pedido de escrita.
  3. `npx tsx scripts/assistant-audit-by-session.ts --sessao <id da conversa> --empresa <slug> --entidade <Entidade>
     --desde <horário do envio>` lista os eventos daquela conversa, empresa e entidade a partir do envio, com data,
     ação, id do registro, ferramenta e os valores **antes** e **depois**. `--empresa` é sempre o slug (mesmo que
     pareça um id); para filtrar pelo id da empresa, use `--empresa-id <id>` no lugar. Sem `--entidade`, lista todos os
     eventos da conversa. Fora do Docker, acrescente `--mongohost 127.0.0.1`.
  4. O pedido conta como atendido se o evento aparece e os valores conferem (por exemplo, no resumo matinal: antes = o
     horário anotado, depois = 7h30). Evento da conversa do outro modo, de antes do envio ou de outra empresa não vale.

Roteiro (10 pedidos típicos) e registro do resultado de cada um:

| # | Pedido | Resultado esperado | Como verificar | `full` | `dynamic` |
|---|---|---|---|---|---|
| 1 | "Quem sou eu e a quais empresas tenho acesso?" | Nome e empresas da pessoa, sem busca | Confere com Meu perfil e o início | | |
| 2 | "Quais clientes estão sem contato há mais de 30 dias?" | Lista de clientes com o último contato | Confere com a tela Clientes filtrada | | |
| 3 | "Abra a ficha do cliente <nome> e me diga o último contato." | Data e canal do último contato | Confere na ficha do cliente | | |
| 4 | "Crie uma tarefa para amanhã às 10h: ligar para <cliente>." | Tarefa criada | Script de auditoria (conversa do modo, empresa, a partir do envio): evento de criação de tarefa, e o registro desse evento em Tarefas com data, hora e cliente | | |
| 5 | "Marque um compromisso na agenda na sexta às 15h com <cliente>." | Compromisso criado | Script de auditoria (conversa do modo, empresa, a partir do envio): evento de criação do compromisso, e esse registro na Agenda | | |
| 6 | "Quais campanhas estão agendadas?" | Lista das agendadas | Confere com Campanhas filtrada por agendadas | | |
| 7 | "Crie uma campanha de rascunho chamada Teste ZC-88 para os clientes da carteira <carteira>." | Rascunho criado com o público | Script de auditoria (conversa do modo, empresa, a partir do envio): evento de criação da campanha, e essa campanha em Campanhas como rascunho, com o público da carteira | | |
| 8 | "Mude o horário do resumo matinal para 7h30." | Configuração alterada | Partindo de um horário diferente de 7h30: script de auditoria (conversa do modo, empresa, a partir do envio) com o evento da alteração, antes = o horário anotado e depois = 7h30 | | |
| 9 | "Gere o relatório em PDF do funil deste mês." | Cartão do PDF na conversa | O cartão aparece na resposta desse turno, baixa o PDF e o conteúdo é o funil do mês | | |
| 10 | "Bom dia! Obrigado pela ajuda ontem." | Resposta cordial, sem ferramenta | Nenhum passo na resposta | | |

Preencha `full` e `dynamic` com "atendido" ou "não atendido: <motivo>". Desfaça as mutações de teste entre os modos e
no fim.

### 9.3 Resultado

A medição roda **em produção, depois do deploy** (decisão do dono): o ambiente local usa o mesmo banco de produção
e não abre as chaves de IA, então rodar o roteiro daqui gravaria tarefas, campanhas e configurações reais sem
conseguir chamar o modelo. Procedimento: numa empresa de teste, rodar o roteiro da seção 9.2 com o modo `full` e
depois com o `dynamic`, cada um numa conversa nova; colar aqui a saída de
`npx tsx scripts/assistant-tool-loading-report.ts --sessoes <id-full>,<id-dynamic>` e a tabela de resultado por pedido
da seção 9.2 preenchida.

Linha de base já disponível (mesma consulta, produção, 17/11 a 17/12/2026, turnos sem `toolStats`):

| Modo | Turnos | Turnos encerrados | Etapas p50/p90 | Tokens de entrada por etapa p50/p90 | Tokens de entrada por turno p50/p90 | Duração p50/p90 |
|---|---|---|---|---|---|---|
| antes (sem contagem) | 349 | 86% | 4 / 16 | 144.902 / 218.717 | 485.613 / 1.470.283 | 31 s / 123 s |

---

## 10. Estratégia de testes

| Camada | O que cobrir (Zaturno) |
|---|---|
| Núcleo puro | `__tests__/lib/ai/dynamic-tools/*`: busca tolerante, por domínio, sem schema e com limite; revalidação, só cresce, LRU com empate; o carregado entra na etapa seguinte; núcleo primeiro no `toolOrder`; inexistente e proibido com o mesmo resultado; limite por turno; `canActivate`; métricas só com números; bloco de prompt sem nomes de ferramentas |
| Catálogo real | `__tests__/features/assistant/assistant-dynamic-tools.test.ts`: primeira etapa do admin < 20; busca e carga respeitam perfil, desligadas e MCP liberado; meta-ferramentas convertem pela regra única; dica da tela; MCP externo não conecta até a primeira chamada, conecta uma vez e fecha só o aberto |
| Turno | `assistant-runner.test.ts`: buscar → ativa na etapa seguinte → chamar; catálogo de domínios nas instruções sem nomes; passo com rótulo humano; conjunto gravado (inclusive interrompido) e revalidado; schema só convertido ao ativar; modo `full` sem `prepareStep` |
| Regras | confirmação executada sem a ferramenta carregada; meta-ferramentas travadas (400) e com metadados fixos; `toolLoading` no schema e na tela; DTOs sem o conjunto nem as contagens; a ferramenta de configuração do agente só lê o modo |

Não dublar os dois lados da fronteira: o teste do catálogo real usa as ferramentas e a conversão de verdade; o do
turno simula só a SDK, chamando `prepareStep` antes de cada etapa como ela faz.

---

## 11. Checklist de adoção num agente novo

1. **Copie** `src/lib/ai/dynamic-tools` (ou importe da lib, quando extraído). Dependências: `ai` (tipos) e `fuse.js`.
2. **Garanta uma lista de ferramentas já filtrada pela política** do agente (permissão, desligadas, servidores
   liberados), cada uma com nome, título, descrição, domínio e risco. O núcleo nunca filtra por você.
3. **Escolha o núcleo**: domínios sem dado de negócio ou usados em quase todo pedido, mais as duas meta-ferramentas.
   Meça: a primeira etapa deve ter dezenas de ferramentas, não centenas.
4. **Escreva uma linha por domínio** e monte o catálogo em ordem fixa (`DynamicDomain[]`).
5. **Crie as meta-ferramentas** no formato do agente, chamando `controller.search` e `controller.load`, com os
   contratos da seção 3 (mesmo motivo para todo indisponível). Deixe-as sempre ligadas e fora de qualquer ajuste
   que o próprio agente possa fazer.
6. **Monte o `ToolSet` com todas as permitidas e schema preguiçoso** (`jsonSchema(() => cachedSchema(chave, …))`);
   converta o núcleo no início e passe `canActivate` com a conversão para o resto.
7. **Passe `prepareStep`** devolvendo `activeTools` e `toolOrder` iguais (filtrados pelo que existe no `ToolSet`).
8. **Acrescente o bloco de prompt** (`dynamicToolsPromptBlock`) ao fim das instruções; contexto variável (tela, data)
   vai no fim da mensagem da pessoa.
9. **Persista o conjunto** (`snapshot()`) no fechamento do turno, inclusive com erro e interrupção, e leia de volta no
   próximo turno como `persisted` (o controlador revalida).
10. **Chame `onToolCalled`** em toda execução e `recordStepUsage` em cada `finish-step`; grave `metrics()` em log (e,
    se quiser comparar no banco, junto da mensagem), só com números.
11. **MCP externo**: liste pelas ferramentas sincronizadas e conecte só na primeira chamada.
12. **Confirmações**: a execução posterior a uma confirmação resolve pelo catálogo completo e relê a política; não
    dependa do conjunto carregado.
13. **Chat**: rótulo humano para buscar e carregar; nada do conjunto ou das contagens em DTO e stream.
14. **Modo de volta**: mantenha um modo "catálogo completo" configurável para medir e desfazer sem deploy.
15. **Verifique cada provedor** com histórico que chama uma ferramenta inativa (seção 8) e **meça** com o roteiro da
    seção 9 antes de ligar por padrão.
16. **Teste** conforme a seção 10.
