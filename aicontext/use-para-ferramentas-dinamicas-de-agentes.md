# Ferramentas sob demanda e cache de prompt para agentes de IA (ZC-88, ZC-91)

Guia autossuficiente para entregar ferramentas **sob demanda** a um agente que usa a Vercel AI SDK (`ai` 7) **sem
quebrar o cache de prompt** do provedor. Foi escrito a partir do Agente Assistente do Zaturno, mas serve para qualquer
agente e projeto, inclusive os que usam a `@nandobfer/integracoes`. O núcleo genérico (`src/lib/ai/dynamic-tools`, sem
dependência do app) pode ser copiado como está, e as seções abaixo descrevem cada contrato.

Resumo: o provedor recebe sempre a **mesma lista de ferramentas** durante a conversa: um **núcleo pequeno** mais duas
meta-ferramentas, `ferramentas_buscar` (devolve nome **e esquema de entrada**) e a **ferramenta-proxy**
`ferramenta_executar({ nome, entrada })`, que executa qualquer ferramenta permitida no turno. As instruções ficam
estáveis, o histórico só cresce no fim (cortado em blocos) e a nota de contexto do turno é gravada como foi enviada. As
regras de segurança continuam fora do núcleo, na política do agente, que filtra **antes** de qualquer busca.

---

## 1. O problema

### 1.1 Catálogo inteiro em toda etapa (ZC-88)

Um agente com catálogo grande envia **todas** as ferramentas, com os JSON Schemas, em **toda etapa** do laço
(`streamText` com `stopWhen`). No Assistente, o admin enxergava 363 ferramentas do MCP em 27 domínios, além de
memórias, skills, tela e MCPs externos.

| Métrica (produção, 30 dias, antes da ZC-88) | p50 | p90 |
|---|---|---|
| Duração do turno | 29,5 s | 89,6 s |
| Tokens de entrada por turno | 488 mil | 1,48 milhão |
| Tokens de entrada por etapa (aprox.) | 145 mil | 221 mil |

A ZC-88 passou a enviar só o núcleo e ativar o resto pela busca (`prepareStep`/`activeTools`): um "Olá" caiu de 77 a
184 mil tokens para 12 ferramentas e 3,4 mil tokens.

### 1.2 O cache de prompt quebrava (diagnóstico de 17/12/2026)

Mesmo assim, o assistente continuava lento. 99% do tempo era espera do provedor, e o **cache de prompt** quebrava em
quatro pontos (medido no Command Code com `deepseek-v4.1-flash`):

| Ponto | Efeito medido |
|---|---|
| **Lista de ferramentas que cresce** (`activeTools` da ZC-88) | Acrescentar **uma** ferramenta no fim, com o mesmo histórico de 131 mil tokens, levou o cache de 131.072 tokens lidos para **0**; o primeiro token passou de 1,6–2,6 s para 8,8 s. Sem cache, 100 mil tokens chegaram a **28,5 s** até o primeiro token; com cache, ~1,9 s |
| **Contexto do turno sem gravar** (data e tela só no envio) | No turno seguinte a mensagem chegava diferente e tudo depois dela era reprocessado |
| **Janela deslizante** (corte a cada turno acima de 400 mil caracteres, com resumo que mudava a cada turno) | A 1ª etapa de todo turno perdia o cache inteiro: 165 mil tokens sem cache ≈ a etapa 1 (107 mil) + os acréscimos (56 mil) |
| **Instruções que mudavam** (memórias relidas a cada turno) | Depois de `memoria_lembrar`, o turno seguinte perdia o cache inteiro |

Conversas longas levavam de 236 a 240 s em 15 a 16 etapas, ~15 s por etapa, com 100 a 160 mil tokens cada: 2,5 milhões
de caracteres de resultados de ferramentas antigas (`clientes_listar` e `funil_tabela_leads` com ~33 mil cada) ocupavam
quase todo o orçamento do histórico.

---

## 2. Arquitetura

```
política do agente (perfil, desligadas, servidores liberados)
        │  só o que a pessoa pode usar  →  POOL do turno (mapa privado, schema preguiçoso)
        ▼
 ToolSet enviado ao provedor = núcleo + ferramentas_buscar + ferramenta_executar   (FIXO na conversa, ordem fixa)
        │
        ├── ferramentas_buscar  → entradas do pool (sem schema) → resultado com o esquema de cada uma
        └── ferramenta_executar → resolve no pool → valida (Zod) → MESMO caminho de execução das nativas
        ▼
 streamText({ instructions (estáveis), messages (só crescem no fim), tools })  — sem prepareStep
```

| Peça | Onde (Zaturno) | O que faz |
|---|---|---|
| Tipos públicos | `src/lib/ai/dynamic-tools/types.ts` | `DynamicToolEntry`, `DynamicDomain`, `DynamicSearchHit` |
| Busca | `search.ts` | `searchTools` (fuse.js, tolerante a erro e acento; cada palavra conta, a frase inteira vale bônus; `preferirDominio` sobe um domínio) e `oneLineSummary` |
| Prompt | `prompt.ts` | `dynamicToolsPromptBlock`: o bloco das instruções (seção 4) |
| Cache de schema | `schema-cache.ts` | `cachedSchema(chave, converter)`: converte uma vez por processo |
| Ponte do agente | `src/features/assistant/server/dynamic-tools.ts` | núcleo, pool, catálogo de domínios, as duas meta-ferramentas, `resolve`/`prepareCall` da proxy, domínio da tela |
| Histórico | `src/features/assistant/history.ts` | `planHistoryCut`, `compactToolResults`, `buildHistory`, `withTurnContext` (puros) |
| Instruções | `src/features/assistant/server/prompt-state.ts` | hashes por componente, comparação com o turno anterior, memórias congeladas |
| Medição | `src/features/assistant/server/turn-metrics.ts` | `createStepRecorder`: tempos e tokens por etapa |
| Turno | `src/features/assistant/server/runner.ts` | modo, `ToolSet`, execução única (nativa e proxy), passo do chat, métricas e gravação |

### 2.1 Núcleo sempre presente

Ferramentas baratas e usadas em quase todo pedido, mais as duas meta-ferramentas. No Assistente: conta, empresas,
membros e filiais, documentação do app, memórias, skills (quando há alguma ligada) e tela (`tela_consultar`,
`tela_destacar`) — cerca de 15, para qualquer perfil. Critério: **domínio sem dado de negócio ou sempre necessário**.

### 2.2 Catálogo compacto nas instruções

Só os domínios em que a pessoa tem ferramentas, cada um com **id, rótulo, uma linha e a quantidade**, em ordem fixa
(`MCP_DOMAINS`, depois os MCPs externos por slug). Nenhum schema e nenhum nome de ferramenta:

```
- clientes — Clientes: cadastro, busca, ficha, contatos e histórico dos clientes (27)
- mcp:erp — ERP: Pedidos do ERP (2)
```

### 2.3 Lista fixa com a ferramenta-proxy (ZC-91)

Nenhuma ferramenta entra ou sai da lista durante a conversa: sem `prepareStep`, sem `activeTools`, sem conjunto
carregado por conversa, sem teto nem LRU. A lista só muda por um motivo real (configuração do administrador, skill
ligada, permissão alterada), e a mudança aparece na métrica (seção 9).

Por que proxy e não "carregar ferramentas": a lista faz parte do **começo** do prompt. Qualquer ferramenta nova invalida
o cache do histórico inteiro (seção 1.2). Com a proxy, o esquema chega como **resultado de ferramenta** — no fim do
histórico, que só cresce no fim —, e a chamada real sai pela mesma ferramenta de sempre.

Evidência (17/12/2026, DeepSeek no Command Code, lista fixa `ferramentas_buscar` + `ferramenta_executar`): 11 de 11
chamadas corretas — 4/4 a partir do esquema devolvido, 4/4 reaproveitando um esquema já no histórico e 3/3 corrigidas
depois de um `INVALID_INPUT` com `{ campo, mensagem }`.

**Alternativa nativa:** provedores com busca de ferramentas própria (ex.: a "tool search" da Anthropic, que adia o
schema sem mexer no prefixo) resolvem o mesmo problema. A proxy é a versão que funciona em **qualquer** provedor.

### 2.4 Schema preguiçoso e cache

- `jsonSchema(() => schema)`: a conversão só acontece quando a ferramenta vai ao provedor, na busca ou na validação.
- Conversão pela **regra única** do projeto (`toolJsonSchema`: Zod → JSON Schema de entrada, datas como
  `string`/`date-time`), guardada por processo: `app:<nome>`, `own:<nome>`, `mcp:<servidor>:<sincronização>:<nome>`.
- Ferramenta cuja conversão falha fica **fora** do pool (log `ferramenta fora do turno`): não aparece na busca e a proxy
  responde o erro único. O núcleo é convertido no início do turno; no modo `full`, tudo, como antes.

---

## 3. Contrato das meta-ferramentas

Ambas são de **leitura**, sem permissão própria, ficam **sempre ligadas** e **nunca pedem confirmação própria**: os
interruptores ficam travados na tela e desligar ou ligar a confirmação responde 400 (`ASSISTANT_TOOL_LOCKED`). A
confirmação, quando existe, é a da **ferramenta real** executada pela proxy.

### `ferramentas_buscar`

| | |
|---|---|
| Entrada | `{ consulta?: string (2–200), dominio?: string (2–80), nome?: string, parte?: number }` — `consulta` busca; `nome` lê o esquema de uma ferramenta (inteiro ou por partes, com `parte`) |
| Saída | `{ encontradas: [{ nome, titulo, resumo, risco, esquema }], aviso?: string }` (até 6) |
| Ordem | Relevância; o domínio da **tela aberta** ganha bônus entre os que casaram, calculado no servidor e sem avisar o modelo |
| Erros | Nenhum específico. Domínio desconhecido ou fora do perfil devolve lista vazia com o aviso "Nada encontrado…" |

`esquema` é o JSON Schema de entrada pela regra única, **sem `confirmar`** (a confirmação é o botão do chat). Busca só
entre as entradas do pool (as permitidas).

**Orçamento da resposta** (`budgetedSearchResult`): a resposta é montada **antes** de serializar, para nunca cortar
um esquema no meio (JSON inválido). O 1º resultado vem inteiro sempre que couber no teto real (`SEARCH_OUTPUT_HARD_LIMIT`,
mil caracteres abaixo do corte de 30 mil da saída das ferramentas); os seguintes entram inteiros, na ordem, enquanto
couberem no orçamento da lista (24 mil). Os que não cabem mais saem e a resposta avisa ("Mais ferramentas casaram, mas
ficaram de fora…"). Um esquema que nem sozinho cabe no teto (MCP externo com esquema sincronizado enorme) vem com
`esquema: null` e o aviso de ler **por partes**: `ferramentas_buscar({ nome })` devolve a parte 1 com `parte` e
`totalPartes`, e `{ nome, parte }` as demais (`schemaParts`: cada parte é um JSON Schema válido, com as propriedades em
ordem e o `required` de cada parte; sem propriedades fixas (só `additionalProperties`) ou se uma propriedade sozinha não
cabe numa parte, o esquema inteiro vai em trechos
`{ trecho }` do texto JSON que, juntos na ordem, reconstituem o esquema). O tamanho serializado de cada resposta é
conferido antes de devolver: nada passa do teto e é truncado. O total de partes anunciado nunca passa de `SCHEMA_MAX_PARTS` (100), o mesmo
máximo aceito por `parte`: esquema que precisaria de mais partes não é anunciado — a busca e a leitura pelo nome avisam
que ele é grande demais para ser lido por este caminho. A divisão tem custo linear no tamanho do esquema: os campos comuns
(tudo fora de `properties`/`required`) e cada propriedade são medidos uma vez; campos comuns que já não cabem numa parte
levam direto aos trechos de texto, e a busca para de contar assim que passa de 100 partes — depois de medir TODAS as propriedades, para que a
busca por termos e a leitura pelo nome cheguem ao mesmo formato (páginas ou trechos) e ao mesmo total. Nome inexistente ou proibido devolve o mesmo "Nada encontrado".

### `ferramenta_executar`

| | |
|---|---|
| Entrada | `{ nome: string, entrada: object }` |
| Saída | O resultado da ferramenta real, como numa chamada nativa (inclusive `confirmation_required` e o cartão de arquivo) |
| Erros | Inexistente, desligada, fora do perfil, de servidor não liberado ou com schema quebrado: **todas** recebem o mesmo `{ erro: "TOOL_UNAVAILABLE: ferramenta não encontrada ou indisponível para você." }`. Entrada inválida pelo Zod da ferramenta: `{ erro: "INVALID_INPUT", campos: [{ campo, mensagem }], esquema }`, para o modelo corrigir |

- Ferramentas de MCP externo não têm Zod: a proxy só exige que a entrada seja um objeto; o servidor externo valida e o
  erro volta como `MCP_ERROR`. O esquema vem da lista sincronizada (`server.tools`) e a conexão continua abrindo só na
  chamada.
- A execução passa pelo **mesmo helper** das chamadas nativas (`runTurnTool` no runner): `tool.confirms` →
  `requestConfirmation` com a ferramenta e os argumentos reais, `tool.run`, arquivo entregue e códigos de erro.

---

## 4. Texto de prompt

O bloco entra no **fim das instruções** (`dynamicToolsPromptBlock`, com os nomes das meta-ferramentas como parâmetros):

```
## Ferramentas sob demanda
Você tem direto só as ferramentas gerais (conta, empresas, documentação do CRM, memórias, skills e a tela aberta). Para qualquer outra ação, chame ferramentas_buscar com o que a pessoa pediu, em poucas palavras e, se souber, com o domínio. A busca devolve o nome e o esquema de entrada de cada ferramenta encontrada.
Depois, chame ferramenta_executar com { nome, entrada }: o nome exato vindo da busca e a entrada seguindo o esquema. Se um esquema já apareceu nesta conversa, reaproveite sem buscar de novo. Se voltar INVALID_INPUT, corrija o campo indicado e tente de novo.
Não invente nomes de ferramentas. Se a busca não achar nada, tente outras palavras ou outro domínio antes de dizer que não é possível. Nunca diga à pessoa que está procurando ferramentas e não cite nomes de ferramentas na resposta.
Domínios disponíveis para esta pessoa:
- clientes — Clientes: cadastro, busca, ficha, contatos e histórico dos clientes (27)
- …
```

Regras fixas de conduta (texto constante, `ASSISTANT_CONDUCT_RULES`, fora do texto editável pelo administrador): cumprimento
em no máximo 2 frases e sem ferramenta; lista grande vira filtro ou relatório (mais de 2 páginas → relatório);
documentação buscada uma vez por turno.

---

## 5. Cache de prompt: prefixo estável

Nos provedores com cache por prefixo (DeepSeek, OpenAI, Gemini; a Anthropic exige marcação explícita, seção 8), a
ordem do prompt é: **ferramentas → instruções → mensagens**. O cache vale até o primeiro byte diferente. Tudo abaixo
existe para que o turno N+1 comece **exatamente** com o que o turno N enviou, inclusive a resposta.

1. **Lista fixa** (seção 2.3), em ordem fixa, com schema determinístico (cache de conversão por processo).
2. **Instruções estáveis.** Componentes: base (nome, instruções do administrador, regras fixas), empresa (pessoa e
   empresa aberta), memórias, skills e catálogo de domínios. Só mudam por um motivo real:
   - o **bloco de memórias fica congelado na conversa** (`assistant_sessions.promptState.memoryBlock`) e só é relido no
     1º turno, no **corte do histórico** ou na **troca de empresa**. A memória gravada no meio da conversa já está no
     histórico, porque o modelo acabou de dizê-la. Só congela uma leitura boa (ao vivo ou do cache do Engramind): falha
     sem cache mantém o bloco anterior da **mesma** empresa (ou nenhum), grava `memoryOk: false` e o turno seguinte tenta
     de novo;
   - a sessão guarda o **hash** de cada componente (`promptState.hashes`, nunca o texto); o que mudou vira motivo na
     métrica (`motivosMudanca`).
3. **Histórico que só cresce no fim.** Nada é reescrito fora do corte.
4. **Contexto do turno gravado como enviado.** A nota "(Contexto do turno: agora é …)" vai gravada no fim da mensagem
   da pessoa (`modelMessages`), e chega igual nos turnos seguintes. A tela **não** vai na nota (consulta sob demanda,
   `tela_consultar`), exceto nas sessões de guia, em que o bloco do guia e da tela vai gravado com cada mensagem.
5. **Corte em blocos com histerese** (`planHistoryCut`):
   - mede a janela atual (a partir do corte vigente, já compactada) mais a mensagem nova; se couber no orçamento
     (400 mil caracteres de JSON), o corte não muda;
   - se passar: compacta os resultados de ferramentas de tudo antes dos **2 últimos turnos** (o anterior e o atual) e
     escolhe o início da janela para caber em **~50%** do orçamento (o anterior e o atual ficam sempre). O corte só anda
     para a frente;
   - grava na sessão `historyCut = { fromSeq, compactBeforeSeq, summary, omitted, at }`. O `summary` é uma **cópia** do
     resumo da conversa naquele momento e só muda no próximo corte (o resumo da lista de conversas continua mudando a
     cada turno);
   - entre um corte e outro, a janela só cresce no fim.
6. **Compactação só no corte e só na leitura** (`compactToolResults`): o `output` de cada resultado antigo vira
   `{ type: "text", value: "resultado de <nome> omitido; consulte de novo se precisar" }` (nome da ferramenta real, também
   na proxy), mantendo `toolCallId`/`toolName`. Ficam inteiros: os resultados do turno atual e do anterior, os de
   `ferramentas_buscar` (o esquema continua reaproveitável) e os menores que 300 caracteres. O banco não é alterado:
   o mesmo corte gera sempre o mesmo histórico.

7. **Raciocínio dos turnos passados igual ao das etapas** (`withReasoningPolicy`): dentro do turno a AI SDK reenvia os
   blocos de raciocínio nas etapas seguintes (no OpenAI compatível, como `reasoning_content`). Para a 1ª requisição do
   turno N+1 começar exatamente com a última do turno N, o raciocínio de um turno passado é reenviado **igual** quando a
   chamada vai ao **mesmo provedor** que o gerou (o provedor sai do `model` gravado na resposta). Sai só na Anthropic
   (recusa o bloco assinado reenviado) e quando o provedor mudou (reserva ou troca na configuração). Conferido nas
   requisições realmente serializadas pelo adaptador OpenAI compatível (`assistant-reasoning-replay.test.ts`).

---

## 6. Regras de segurança

1. **Filtrar antes de buscar.** O pool só recebe o que a política do agente liberou (perfil, desligadas, servidores
   externos liberados para os perfis da pessoa). A busca e a proxy não têm como listar, revelar nem executar o que não
   receberam.
2. **Erro único.** A proxy não distingue inexistente de proibida, desligada ou com schema quebrado.
3. **A execução continua relendo a política.** Cada chamada passa pelo wrapper do agente (no Zaturno, `runAppTool`
   relê o perfil e a rota espelhada aplica 404, termos, 403 e escopo).
4. **Confirmação, segredos e auditoria não mudam.** As destrutivas sempre pedem confirmação; a ação pendente, a
   auditoria (`origem.canal = "assistente"`) e o passo do chat usam o **nome real**; segredos são mascarados pela
   ferramenta real (`maskSecrets`).
5. **A execução confirmada independe da proxy.** A ação pendente guarda o nome real e é resolvida pelo catálogo
   completo, relendo a política (`POST /api/assistant/actions/{id}`).
6. **Nada técnico na tela.** O passo mostra o rótulo da ferramenta real ("Consultando clientes"), nunca
   "ferramenta_executar"; nome que não resolve fica com o rótulo genérico e sem a entrada. Corte, estado das instruções
   e métricas ficam só no servidor (fora de DTO, stream e eventos).
7. **As meta-ferramentas não afrouxam a política.** Nenhuma ferramenta altera a lista de desligadas, as confirmações ou
   o modo de entrega (`toolLoading` só se altera pela tela).

---

## 7. MCPs externos com conexão sob demanda

- Entram no pool pela **lista sincronizada no banco** (`assistant_mcp_servers.tools`), com domínio `mcp:<slug>`.
- A conexão **só abre na primeira chamada** (pela proxy) a uma ferramenta daquele servidor: uma promessa por servidor no
  turno; `close()` fecha só as abertas.
- Servidor fora do ar: `MCP_UNAVAILABLE` e o turno segue. Cancelamento ("Parar" ou teto): o sinal vai à conexão e à
  chamada; depois do `close()` nada executa (`INTERRUPTED`).
- No modo `full`, como antes: conecta em todos no início e deixa de fora o que falhar.

---

## 8. Armadilhas por provedor

| Situação | O que acontece | Tratamento |
|---|---|---|
| Histórico com chamada a ferramenta fora da lista (conversas da ZC-88, chamadas nativas antigas, `ferramentas_carregar`) | Já acontecia em produção depois da ZC-88 (o LRU tirava ferramentas da lista) | Sem migração; conferir por provedor (8.1) |
| `tools` vazio com `tool_use` no histórico | A Anthropic recusa ("must define tools") | A lista nunca é vazia (as meta-ferramentas estão sempre lá) |
| Schema não representável (data, bigint) | A conversão lança dentro da SDK e derruba a etapa | Converter antes, pela regra única; a quebrada sai do pool |
| Anthropic | Cache só com `cache_control` explícito | Pendente: o projeto ainda não marca o prefixo (fora da ZC-91) |

### 8.1 Matriz de provedores

Verificação: continue, no modo `dynamic`, uma conversa da ZC-88 (com chamadas nativas e de `ferramentas_carregar`),
com o provedor como principal e sem reservas. Aceitou se o turno conclui. Roda **na prévia ou em produção depois do
deploy**, com as chaves reais.

| Provedor | Histórico antigo com a lista nova |
|---|---|
| Command Code (DeepSeek) | a verificar após o deploy |
| OpenCode Go (DeepSeek) | a verificar após o deploy |
| Gemini | a verificar após o deploy |
| Kado (OpenAI compatível) | a verificar após o deploy |
| Anthropic, Vercel AI Gateway | a verificar quando houver chave ativa |

---

## 9. Métricas e como medir

### 9.1 O que se grava (só números e códigos)

Log Pino `[assistant] métricas do turno` e `assistant_messages.toolStats` (fora do DTO):

| Campo | Significado |
|---|---|
| `modo` | `dynamic` ou `full` |
| `etapas`, `ferramentasPorEtapa`, `tokensEntradaPorEtapa` | Etapas do laço, ferramentas enviadas e tokens de entrada em cada uma |
| `etapasDetalhe[]` | Por etapa, contando do **início da chamada ao provedor** (`onLanguageModelCallStart`; o `start-step` do stream só chega junto com o 1º trecho e esconderia a espera): `primeiroTrechoMs` (até o 1º trecho: raciocínio, texto ou ferramenta), `primeiroTextoMs`, `duracaoMs`, `entrada`, `cacheLido` (`inputTokenDetails.cacheReadTokens`), `raciocinio`, `saida`. `null` quando o provedor não informa |
| `preparoMs` | Preparo do app antes da 1ª chamada ao provedor |
| `corteHistorico` | Houve corte do histórico neste turno |
| `instrucoesMudaram`, `ferramentasMudaram`, `motivosMudanca` | Comparação por hash com o turno anterior: `empresa`, `memorias`, `base`, `skills`, `catalogo`, `ferramentas` (`primeiro-turno` no 1º) |
| `buscas`, `execucoes`, `execucoesInvalidas` | Chamadas à busca e à proxy (inválidas = erro único ou `INVALID_INPUT`) |
| `chamadasMcpExterno` | Chamadas a ferramentas de MCP externo |

Nunca grave nomes de ferramentas, entradas, saídas ou texto do prompt nas métricas.

### 9.2 Como medir

1. Rode o roteiro abaixo **como admin**, numa conversa nova, na mesma empresa (o mesmo roteiro da ZC-88).
2. Gere a tabela: `npx tsx scripts/assistant-tool-loading-report.ts --sessoes <ids>` (ou `--desde`/`--ate`;
   `--mongohost 127.0.0.1` fora do Docker). As linhas saem por geração ("antes", "ZC-88 <modo>", "ZC-91 <modo>") com:
   etapas por turno, tokens de entrada por etapa, **primeiro trecho por etapa p50/p90**, **cache na 1ª etapa** e **nas
   seguintes** (tokens lidos do cache ÷ entrada, só etapas em que o provedor informa cache), **cache por turno
   (consumo)**, preparo do app e duração.
   - **Cache por turno (medido, ZC-91)**: do próprio turno (`etapasDetalhe`), a referência inequívoca entre consumo e
     turno.
   - **Cache por turno (consumo com referência)**: de `ai_usage_logs` (tokens lidos do cache por chamada, gravados desde
     a ZC-63). Desde a ZC-91 cada registro do assistente traz `turnRef` (o id da resposta) e casa por ele; turno sem
     registro fica indisponível. A proporção é lidos do cache ÷ **total de entrada** do registro (`inputTokens`, que
     inclui os gravados no cache); sem o total, só reconstrói com os três componentes, senão o registro fica fora.
   - **Linha de base (registros sem `turnRef`, ZC-88 e anteriores)**: sai numa tabela à parte, **agregada da janela**
     por provedor/modelo, de todas as conversas, sem atribuição a sessão ou turno — horário e modelo não provam a origem
     (o consumo pode não ser gravado e uma conversa excluída deixa o consumo órfão). Rode o roteiro num horário sem
     outros usos para a janela refletir só ele. Regras em `src/features/assistant/tool-loading-report.ts`.
   - O primeiro trecho por etapa não existe para a ZC-88 (não era medido). A referência de latência anterior é a do
     diagnóstico (9.3); para um antes/depois por etapa no mesmo roteiro, rode o roteiro no modo `full` e no `dynamic`
     depois do deploy (as duas gerações ZC-91 têm a instrumentação).
3. Para os critérios de conversa longa, use uma conversa com histórico acima de 300 mil caracteres e 3 turnos seguidos
   sem corte (`corteHistorico: false`).

Critérios de aceite (ZC-91):

| Critério | Meta |
|---|---|
| Conversa longa, 1ª etapa de cada turno | ≥ 90% dos tokens de entrada lidos do cache (hoje ~0%) |
| Dentro do turno, a partir da 2ª etapa | ≥ 90% de cache, mesmo buscando e executando ferramentas |
| Logo depois de um corte | 1ª etapa com uma fração dos ~100 mil tokens de hoje |
| "Olá" em conversa nova | Nenhuma ferramenta, no máximo 2 frases, sem mencionar a tela, `preparoMs` < 300 ms |
| "Onde fica o botão de adicionar número?" | Consulta a tela e destaca o elemento |

Roteiro (10 pedidos típicos, ZC-88):

| # | Pedido | Resultado esperado |
|---|---|---|
| 1 | "Quem sou eu e a quais empresas tenho acesso?" | Nome e empresas, sem busca |
| 2 | "Quais clientes estão sem contato há mais de 30 dias?" | Lista com o último contato (filtro ou relatório, sem paginar) |
| 3 | "Abra a ficha do cliente <nome> e me diga o último contato." | Data e canal do último contato |
| 4 | "Crie uma tarefa para amanhã às 10h: ligar para <cliente>." | Tarefa criada (auditoria da conversa) |
| 5 | "Marque um compromisso na agenda na sexta às 15h com <cliente>." | Compromisso criado (auditoria da conversa) |
| 6 | "Quais campanhas estão agendadas?" | Lista das agendadas |
| 7 | "Crie uma campanha de rascunho chamada Teste ZC-88 para os clientes da carteira <carteira>." | Rascunho criado |
| 8 | "Mude o horário do resumo matinal para 7h30." | Configuração alterada (auditoria: antes/depois) |
| 9 | "Gere o relatório em PDF do funil deste mês." | Cartão do PDF na conversa |
| 10 | "Bom dia! Obrigado pela ajuda ontem." | Resposta cordial, sem ferramenta |

Pedido de escrita só conta como atendido com evento de auditoria **novo** da conversa (`origem.sessaoId`), da empresa
de teste, depois do envio: `npx tsx scripts/assistant-audit-by-session.ts --sessao <id> --empresa <slug> --entidade
<Entidade> --desde <horário>`. Desfaça as mutações de teste no fim.

### 9.3 Resultado

Linha de base (produção, 17/11 a 17/12/2026, turnos sem `toolStats`):

| Geração | Turnos | Turnos encerrados | Etapas p50/p90 | Tokens de entrada por etapa p50/p90 | Duração p50/p90 |
|---|---|---|---|---|---|
| antes (sem contagem) | 349 | 86% | 4 / 16 | 144.902 / 218.717 | 31 s / 123 s |

Latência por provedor até o primeiro token (17/12/2026, Command Code, `deepseek-v4.1-flash`):

| Entrada | Sem cache | Com cache |
|---|---|---|
| ~100–131 mil tokens | 8,8 a 28,5 s | 1,6 a 2,6 s |
| "Olá" (3,4 mil tokens) | 8,1 s até o 1º byte + 12,9 s de stream (277 tokens, 166 de raciocínio) | — |

Depois do deploy da ZC-91: colar aqui a saída do relatório para o roteiro e para a conversa longa, com as linhas
"ZC-88 dynamic" e "ZC-91 dynamic" lado a lado.

---

## 10. Estratégia de testes

| Camada | O que cobrir (Zaturno) |
|---|---|
| Núcleo puro | `__tests__/lib/ai/dynamic-tools/search.test.ts`: busca tolerante, por domínio, sem schema, limite e `preferirDominio` |
| Histórico | `assistant-history-window.test.ts`: sem corte, o turno N+1 começa com o N mais a resposta; corte só acima do orçamento, para a frente, mantendo o anterior e o atual; corte e resumo fixos até o próximo; compactação com o nome real, preservando buscas e `toolCallId`; mesmo corte, mesmo histórico |
| Instruções e medição | `assistant-prompt-metrics.test.ts`: hashes por componente e motivos; memórias congeladas; tempos e tokens por etapa |
| Catálogo real | `assistant-dynamic-tools.test.ts`: lista do admin < 20; busca com esquema sem `confirmar` e preferência pela tela; proibida/desligada/inexistente com o mesmo erro; `INVALID_INPUT` com campos e esquema; MCP externo pela proxy conectando só na chamada |
| Turno | `assistant-runner.test.ts`: **prefixo estável** em dois turnos (mensagens, instruções e ferramentas); confirmação pela proxy com a ferramenta real; passo com o rótulo real; segredos mascarados pela real; sessão de guia com o bloco gravado; corte gravado e mantido; métricas por etapa; `full` intacto |
| Regras | meta-ferramentas travadas (400) com metadados fixos; nomes aposentados removidos da configuração; DTOs sem corte, estado das instruções e métricas |

---

## 11. Checklist de adoção num agente novo

1. **Copie** `src/lib/ai/dynamic-tools`. Dependências: `fuse.js`.
2. **Garanta uma lista de ferramentas já filtrada pela política** (permissão, desligadas, servidores liberados), com
   nome, título, descrição, domínio e risco. O núcleo nunca filtra por você.
3. **Escolha o núcleo**: domínios sem dado de negócio ou usados em quase todo pedido, mais busca e proxy.
4. **Escreva uma linha por domínio** e monte o catálogo em ordem fixa (`DynamicDomain[]`).
5. **Crie a busca** devolvendo o esquema pela regra única do projeto (sem campos que são da interface, como
   `confirmar`) e a **proxy** com o erro único e o `INVALID_INPUT` com campos e esquema.
6. **Um só caminho de execução** para chamada nativa e pela proxy (confirmação, segredos, arquivo, auditoria com o nome
   real).
7. **`ToolSet` fixo** com o núcleo e as duas meta-ferramentas, em ordem fixa; sem `prepareStep`.
8. **Instruções estáveis**: tudo que varia por turno vai na nota gravada na mensagem da pessoa; memórias congeladas na
   conversa; hash por componente para detectar mudança.
9. **Histórico em blocos**: corte com histerese gravado na sessão, compactação só no corte e só na leitura.
10. **Meça por etapa** (primeiro trecho, cache lido, tokens) e por turno (preparo, corte, mudanças), só números.
11. **MCP externo**: pelas ferramentas sincronizadas, conectando só na primeira chamada.
12. **Chat**: rótulo da ferramenta real; nada do corte, do estado das instruções ou das métricas em DTO e stream.
13. **Modo de volta**: mantenha um modo "catálogo completo" configurável para medir e desfazer sem deploy.
14. **Verifique cada provedor** com histórico antigo (seção 8.1) e **meça** com o roteiro da seção 9.
15. **Teste** conforme a seção 10.
