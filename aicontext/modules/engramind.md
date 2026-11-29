# Módulo: Engramind — memórias do Agente Atendente (`src/features/engramind/`)

As memórias do Agente Atendente (global, por empresa e por contato) ficam no **Engramind** (ZC-2), a
rede de memórias usada também pelo Opex e pelo dndicas, consumida pela lib `@engramind/client`
(0.14.0) no **modo app**. O universo de memórias da lib (ZC-36) usa o `@xyflow/react` (dependência peer). O Engramind é a **fonte de verdade**; o Mongo guarda só a integração, o
cache do contexto, o estado de saúde e a fila de pendências. Nada do Engramind é chamado do
navegador.

## Canais e agente

| Memória | Canal | Quem grava |
|---|---|---|
| Global (todas as empresas) | `zaturno/vendedor/global` | Integrações › Inteligência artificial › Agente Atendente |
| Da empresa | `zaturno/empresas/<companyId>` | Configurações › Agente Atendente › Memórias |
| Do contato | `zaturno/empresas/<companyId>/contatos/<contactId>` | Ferramentas do agente; a equipe edita/arquiva |

- `companyId`/`contactId` = ObjectId em hex minúsculo. O canal do contato é **sempre aninhado sob a
  empresa** (`src/features/engramind/constants.ts`: `companyChannel`, `contactChannel`,
  `parseMemoryChannel`, `turnChannels`).
- **Agente único** `zaturno/agente-vendedor` (token `agent` `read+write+delete`, cifrado no campo
  `agentToken` da integração). Assinaturas: exata `zaturno/vendedor/global` (`inject`) e prefixo
  `zaturno/empresas/*` (`inject`).
- **Por que um agente só (decisão do dono):** com um agente por empresa, quem escolhe o token certo
  continuaria sendo o servidor do CRM (mesma fronteira de confiança), a um custo muito maior (N
  agentes e tokens, provisionamento a cada empresa nova, rotação). O isolamento é do servidor:
  1. os canais são montados só no servidor a partir do `companyId` resolvido (slug da URL ou
     conversa) e do `contactId` lido do banco filtrado pela empresa — nunca do cliente nem do modelo;
  2. toda leitura (contexto, lista) informa os canais: `assertChannelSelection` recusa seleção vazia
     (com o prefixo, o agente alcançaria todas as empresas) e canal de outra empresa;
  3. editar/arquivar/excluir pelo id faz antes `get` e confere `memory.channel` — outro canal →
     "Memória não encontrada" (404), como se não existisse (também na entrega da fila).
- **Criação dos canais**: o token de app não tem `create_channel`; o canal nasce pela **assinatura
  exata** do agente (`inject`) + nome pt-BR (`ensureChannel`/`tidyChannel`, `server/channels.ts`). O
  da empresa nasce na configuração automática (empresas existentes) ou na primeira gravação; o do
  contato, na primeira memória daquele contato (`withChannel`: `CHANNEL_NOT_FOUND` →
  garante o canal e repete uma vez). Nomes: `Agente Atendente · global`, `Agente Atendente · <empresa>`,
  `Contato · <nome do contato>`.

## Integração `engramind` (Administração › Integrações › Engramind)

- Campos: **URL base** (`ENGRAMIND_BASE_URL`), **URL pública do CRM** (origem do webhook; vazio =
  `NEXT_PUBLIC_APP_URL`), **Token do app** (`kind: app` do app `zaturno`, emitido no Opex;
  `ENGRAMIND_APP_TOKEN`). `agentToken` e `webhookSecret` são `managed`: só a configuração automática
  grava (o PATCH genérico recusa e a tela não os mostra).
- Permissões: `integrations.engramind.view` (ver a tela e o estado), `.edit` (sensível: conexão,
  configuração automática e pendências), `.explore`.
- Aba **Rede de memórias** (painel do módulo `@nandobfer/integracoes/engramind`, ZC-71): **Configuração automática** (passos com o
  resultado; "Executar/Repetir"), **Estado** (contexto disponível ou "indisponível desde …" com o
  motivo, última leitura com sucesso, token do agente, webhook) e **Pendências** (total, última
  entrega, falhas com "Descartar" confirmado e "Entregar agora"). Tempo real pelo evento
  `engramind-updated` (`{ type }`) no canal `private-integration-engramind`.
- Aba **Memórias** (ZC-71, aba do módulo `/engramind`; o CRM injeta quem lê e os nomes legíveis em `server/module.ts`): o universo de memórias do **app inteiro**
  (todos os agentes e canais que o token de app alcança), no padrão da rede do dndicas: proxy só leitura
  `/api/integrations/engramind/universo/*` (`server/app-universe.ts`, lista de operações em
  `display/app-universe.ts`; escrita → 403 `ENGRAMIND_READ_ONLY` sem chamar o Engramind) e rótulos legíveis dos canais
  (`/api/integrations/engramind/universo-rotulos`: nomes de empresas, contatos e pessoas, nunca o id; canal que o token
  alcança e o CRM não reconhece — de outro agente ou de padrão novo — continua na rede como "Outro canal", sem o
  slug). Token do app recusado pelo Engramind: a rota responde o status e a mensagem do cliente (409
  `ENGRAMIND_AUTH_INVALID`, "O Engramind recusou o token do app…") e a aba mostra o erro com "Tentar novamente", nunca
  uma rede vazia. Acesso:
  `integrations.engramind.view` + `integrations.ai.view` + todas as empresas (senão 403
  `ENGRAMIND_MEMORIES_FORBIDDEN` e o motivo na tela). Um único escopo de universo na tela, com `QueryClient` próprio.
  Sem URL base ou token de app: "Rede de memórias não configurada", com o atalho "Abrir a aba Geral" (`MemoriesNotConfigured`).
- Cliente (`server/client.ts`): `createEngramindClient` com User-Agent `zaturno-crm`, timeout de 10 s
  e `onDebug` no debug da integração só com método, URL, status e duração (nunca corpo, texto de
  memória ou token). A integração é lida a cada chamada.
- Teste de conexão (`server/tester.ts`): `/health/ready`, `whoami` do token de app (app `zaturno`),
  `whoami` do agente e o contexto do canal global; sem token do agente, amarelo.

### Configuração automática (`server/bootstrap.ts`, idempotente)

1. `whoami` (exige `kind: app` do app `zaturno`);
2. agente `zaturno/agente-vendedor` (existente reaproveitado, desativado reativado);
3. canal global (assinatura exata) e o prefixo `zaturno/empresas/*`;
4. canais de todas as empresas existentes (falha de uma vira aviso; a primeira gravação tenta de novo);
5. token do agente (reemitido se falta, foi revogado, expirou ou tem outros escopos; o anterior é revogado);
6. webhook `<URL pública>/api/engramind/webhook` com segredo novo (pulado se já está igual; marcador
   `webhookPending` contra divergência no meio).

Uma execução por vez **em todas as instâncias**: no processo, uma chamada concorrente espera a que
está rodando; entre instâncias (Vercel/réplicas Docker), a trava `engramind_state.bootstrapLease`
(dono + validade de 2 min, renovada a cada passo e a cada 20 empresas; solta no fim só pelo próprio
dono; vencida, outra execução assume) faz a segunda execução desistir com "Outra configuração
automática está em andamento…" sem tocar no Engramind. A troca do token do agente é ainda
**condicional** ao `agentTokenId` lido antes de emitir: se outra execução gravou outro token no meio,
o desta é revogado (nunca fica órfão) e o passo vira aviso. Cada passo é auditado (`Engramind`, sem
segredos) e logado. Sem token do agente
gravado, o primeiro uso dispara a configuração em segundo plano (no máximo a cada 5 min) e espera até
3 s.

## Contexto do turno (`server/memory-context.ts`)

`buildAgentContext` pede **dois blocos** com o token do agente (`GET /v1/context`, formato `tagged`):

- `[zaturno/vendedor/global, zaturno/empresas/<companyId>]` → seção **"Memórias e instruções
  permanentes"** do prompt de sistema;
- `[zaturno/empresas/<companyId>/contatos/<contactId>]` → seção **"Memórias do contato"** do prompt do
  turno, com os ids `#m_…` que as ferramentas de memória usam (canal ainda inexistente → vazio).

Cada combinação de canais tem um cache persistente (`engramind_context_cache`, `_id` = sha256 dos
canais, `companyId` indexado) enviado como `If-None-Match` (o `304` reaproveita o bloco). Engramind fora
do ar ou sem token: o turno usa o último bloco em cache (log `warn` "usa o cache") ou segue sem
memórias; grava `engramind_state.memoryContext` (`lastOkAt`, `unavailableSince`, `lastError`).
Integração não configurada: sem memórias e sem aviso. **Nunca lança.** O Simulador lê o global e o da
empresa do Engramind e formata as memórias do contato em memória no mesmo formato de linha
(`formatSimulatedContactBlock`); nada do simulador é gravado.

## Gravações

| Caminho | Token | Origem (`origin`) | Engramind fora do ar |
|---|---|---|---|
| Global/empresa pela tela (`src/features/ai/server/agent-memory-service.ts`) | agente | `{ source: "usuario", label: <userId> }` | 503 acionável |
| Edição/arquivamento do contato pela equipe (`contact-memory-service.ts`) | agente | `{ source: "usuario", label: <userId> }` | 503 acionável |
| Ferramentas do agente (`contactMemoryPort`) | agente | `{ source: "agente-vendedor", label: "Agente Atendente" }` | fila de pendências |

- Criar sempre usa `key` determinística + `upsert` (`mem-<uuid>` na tela; `ctm-<ObjectId>` no agente):
  repetir a entrega nunca duplica.
- **Resumo = título do Redator** (decisão do dono): grava-se só o texto; o resumo exibido é o `title`
  (o provisório — a primeira frase — enquanto `title_state = pending`). O uso "Resumo" não formata
  mais memórias. O Redator pode revisar o texto (`redator.rewrite_text`): o token de app não desliga
  isso por canal.
- Limites mantidos: 50 ativas por escopo (global/empresa, `409 MEMORY_LIMIT`); 20 por contato (a
  menos recente é arquivada ao criar a 21ª — também na entrega da fila; reentregar a mesma chave não
  arquiva nada). As listas do contato mostram as 20 mais recentes, das mais antigas para as mais novas. Excluir global/empresa = `delete`; contato = `archive`.
- Auditoria: `MemoriaAgente` (global/empresa) e `MemoriaContato` (contato), com o texto.
- Erros (`server/errors.ts`): indisponível/sem configuração/token recusado → 503 pt-BR; memória
  inexistente → 404; validação do texto → 400 com a mensagem do Engramind.

## Fila de pendências (`server/pending-writes.ts`, `engramind_pending_writes`)

Só para as ferramentas do agente (o turno segue). **Uma entrada por canal + chave** (`upsert`: a
`key`; `update`/`archive`: o id da memória); a gravação mais nova substitui a pendente. A criação
enfileirada devolve o id `pendente:<key>`: atualizar/remover esse id altera ou apaga a entrada da
fila (se já foi entregue, a memória é achada pela chave). Log `warn` ao enfileirar (empresa, canal,
operação; nunca o texto). Entregue pela rotina interna **`engramind-entregar-pendencias`** (a cada
minuto, Docker e Vercel pelo mesmo agendador) e por "Entregar agora": recusa de validação vira
falha visível (`failed`); Engramind ainda fora mantém a entrada (o lote para depois de 3 falhas de
rede seguidas); memória editada/arquivada que não existe mais no canal da entrada é descartada.
Nada lê a fila para o prompt nem para as telas.

## Webhook (`POST /api/engramind/webhook`, `server/webhook.ts`)

Público, autenticado só pela assinatura HMAC (`Engramind-Signature`, janela de 300 s; inválida →
401). Registrado em `PUBLIC_ROUTE_PATTERNS` e `PUBLIC_ROUTES_OUTSIDE_SPEC` (callback do Engramind,
não é API para terceiros — fora da especificação OpenAPI); `engramind` é slug reservado. Evento
repetido (mesmo id, 24 h em `engramind_webhook_events`) é descartado. Um `memory.*` (menos
`memory.consumed`) marca o cache do canal como sujo (o próximo turno pede sem `If-None-Match`) e avisa
as telas pelo Pusher só com ids: global → `ai-memories-updated` no canal da integração de IA;
empresa → `sales-agent-memories-updated` no canal da empresa; contato → `contact-memories-updated` nas
conversas e `client-contact-memories-updated` na ficha (o contato é conferido na empresa do canal);
canais do assistente → `ai-memories-updated` com `{ escopo: "assistente-global|assistente-empresa|assistente-usuario" }`.
Também recalcula as similares da memória criada ou editada e tira a removida do cache (ZC-36, abaixo).

## Decisões registradas (ZC-2)

1. Agente único com assinatura por prefixo (isolamento pelo servidor, acima).
2. Canais `zaturno/vendedor/global`, `zaturno/empresas/<companyId>`, `…/contatos/<contactId>`.
3. `client_memories` (memórias do vendedor na ficha) **fica no Mongo**: não entra no prompt do agente.
4. Resumo/título pelo Redator do Engramind.
5. Corte direto, **sem migração**: não havia memórias em produção (ambiente em preparação); os
   modelos `AgentMemory`/`ContactMemory` saíram do código.
6. **ZC-21:** o agente passou a "Agente Atendente" (`AGENT_NAME` = `SALES_AGENT_NAME`); canais `Agente
   Atendente · global` e `Agente Atendente · <empresa>`. Os slugs não mudaram. O nome e a descrição do
   agente, do canal global e dos canais das empresas no Engramind só mudam ao **repetir a configuração
   automática** (que força a renomeação); a descrição dos canais de contato já criados e a `origin.label`
   das memórias antigas ficam com o nome anterior (o CRM não lê esse rótulo).

## APIs (sessão)

| Rota | Permissão |
|---|---|
| `GET /api/integrations/engramind/connection` | `integrations.engramind.view` |
| `POST /api/integrations/engramind/connection/bootstrap` | `integrations.engramind.edit` |
| `POST /api/integrations/engramind/pending-writes` (entregar agora) | `integrations.engramind.edit` |
| `DELETE /api/integrations/engramind/pending-writes/{id}` | `integrations.engramind.edit` |

As rotas de memórias continuam as mesmas (`/api/ai/memories/**`, `/api/{slug}/settings/sales-agent/memories/**`,
`/api/{slug}/conversations/{id}/contact-memories/**`, `/api/{slug}/clients/{id}/contact-memories/**`) e servem às
ferramentas (MCP e assistente) e às listas das fichas e do Atendimento (ZC-74); as telas de configuração usam os proxies dos universos (`/api/ai/agent-memory/**` e
`/api/{slug}/agent-memory/**`, abaixo).

## Universo do agente nas telas do CRM (ZC-36)

As telas de memórias de agente usam o **universo do agente** da lib (`AgentUniverse`) — exceto a ficha do
lead/cliente, a ficha lateral e o painel do cliente do Atendimento, que mostram uma **lista expansível** desde a
ZC-74 (`ClientAgentMemories` e `ContactMemoriesSection`, ver `sales-agent.md`, "Memórias do agente") —, pelo card único
`src/features/engramind/components/AgentMemoryUniverseCard.tsx` (variantes `card` — cartão do DS com
`fill="viewport"` e `NETWORK_FILL_BLOCK_PROPS` —, `section` — bloco compacto da ficha e do Atendimento, com título,
contagem de ativas e `hideWhenEmpty` — e `bare` — só o universo, dentro do cartão do assistente):

| Tela | Escopo (proxy) | Canais | Escrita |
|---|---|---|---|
| Integrações › IA › Agente Atendente (memórias globais) | `/api/ai/agent-memory/vendedor` | `zaturno/vendedor/global` | `integrations.ai.edit` |
| Configurações › Agente Atendente › Memórias | `/api/{slug}/agent-memory/empresa` | `zaturno/empresas/<companyId>` | `sales_agent.configure` + todas as filiais (também para ler) |
| Integrações › IA › Agente Assistente › Memórias | `/api/ai/agent-memory/assistente/global\|empresa/{id}\|usuario/{id}` | o canal do escopo | `integrations.ai.edit` |
| ~~Ficha do lead/cliente e ficha lateral~~ (sem consumidor na tela desde a ZC-74; o escopo continua no servidor) | `/api/{slug}/agent-memory/cliente/{clientId}` | os de todos os contatos do cliente | `conversations.contact_memories`, sem criação |
| ~~Painel do Atendimento~~ (sem consumidor na tela desde a ZC-74; o escopo continua no servidor) | `/api/{slug}/agent-memory/conversa/{conversationId}` | o do contato da conversa | `conversations.contact_memories`, sem criação |

- **Provider** (`components/ZaturnoEngramindProvider.tsx`): `EngramindProvider` no modo `app` (`app="zaturno"`), fonte
  de dados pelo axios do projeto (`hooks/useAgentMemoryUniverse.ts`: o erro vira `EngramindError` com a mensagem
  pt-BR), `navigation`/`renderLink` do Next, `notify` do sonner, `universeLayout` fixo, `relatedMemories`,
  `channelLabels` (vindos do servidor) e `hideChannelSlug`. **Sem SSE** (`events={null}`): o tempo real é o Pusher do
  CRM. Um `QueryClient` **por escopo** (as chaves da lib não levam a fonte de dados; sem ele, trocar de empresa
  mostraria por um instante o cache da anterior), recriado quando o escopo muda. A fonte de dados da lib é global ao
  módulo: **uma tela monta um escopo só**.
- **Proxy por escopo** (`server/scoped-proxy.ts` + `server/agent-memory-scopes.ts`): o navegador nunca escolhe
  canais. O escopo vem do caminho; o servidor resolve a empresa do slug (404 genérica), a sessão, as permissões e o
  escopo de dados (cliente/conversa no escopo; administração exige `companyAccess = "all"` além de
  `integrations.ai.view`/`.edit` — decisão aprovada no plano da ZC-36, a mesma regra das memórias globais do MCP) e monta os canais. Lista
  fechada de operações (`matchProxyRoute` da lib, modo `app`):
  - estrutura montada pelo servidor: `agents` (só o agente do escopo), `subscriptions` (uma exata por canal do
    escopo, sem os `reaches` dos prefixos, que listariam outras empresas) e `channels` (os do escopo, lidos com o
    token de app para saber se estão arquivados; canal que ainda não existe aparece ativo; o nome é o rótulo legível);
  - `consumer-settings` e `categories` (token de app); `channels/{c}/stats` só com `c` do escopo;
  - `memories` (GET) com `channels=` forçado e a resposta filtrada de novo; `memories/{id}/…` lê a memória antes
    (inclusive arquivada) e confere o canal — fora do escopo, 404 "Memória não encontrada";
  - escrita sem permissão → 403 "Você não tem permissão para alterar estas memórias."; criar só nos canais de criação
    do escopo (contato: nenhum), com chave `mem-<uuid>`, origem `usuario` e `withChannel`; tetos de ativas por canal
    (50 global/empresa/assistente, 20 contato e pessoa) ao criar, reativar e mover (409 `MEMORY_LIMIT`); conflito de
    versão → 409 `MEMORY_VERSION_CONFLICT`; toda mutação grava auditoria (`MemoriaAgente` ou `MemoriaContato`, com a
    empresa), log e o aviso Pusher do escopo;
  - `labels` (rótulos dos canais do escopo) e `related-memories` (similares);
  - qualquer outra operação (tokens, agentes, assinaturas, canais, `hints`, busca, importação, contexto, `whoami`) → 404.
- **Layout fixo** (`display/universe-layout.ts`, `UNIVERSE_LAYOUT`): o JSON aprovado pelo dono, validado pelo
  `universeLayoutSchema` (sem `$schema`/`version`, que são do arquivo). Anéis a partir de 150 px (+200 px por anel,
  120 px entre vagas, mínimo 6 por anel, giro de 34,95°), mais novas por fora, agrupamento por similaridade com uma
  aresta por memória (sem link do agente ao centro), desvio de 35/32 com semente 0 (posições determinísticas),
  distância mínima de 42 px, partículas de 10 a 50 px pulsando as criadas pelo agente e 200 memórias por página. Não
  há tela de configuração.
- **Similares** (`server/related-memories.ts`, coleção `engramind_related_memories`: `_id` = id da memória, `channel`,
  `companyId` indexado — `null` no global e nas pessoas —, `related`, `memoryVersion`, `computedAt`, `failedAt`): a
  fonte é o `similar` de `GET /v1/memories/{id}` com o token do agente (nunca `POST /v1/hints`, que conta uso e
  dispara `memory.consumed`). Sem processo em segundo plano (Vercel): cada pedido do universo calcula na própria
  requisição no máximo 25 memórias que faltam (4 ao mesmo tempo) e responde `pending`; a tela pede de novo a cada 4 s
  até completar. Falha marca `failedAt` (tentada de novo depois de 10 min). O webhook recalcula as criadas/editadas e
  tira as removidas. A resposta só traz memórias e alvos do escopo.
- **Canais sem ids** (`display/channel-labels.ts`, `agentChannelLabels`, módulo puro usado no servidor): global do
  vendedor → "<Agente> · Global"; empresa → "Empresa · <nome>"; contato → "Contato · <nome>" (o `prefix` esconde o
  id da empresa no meio do slug); assistente → "<assistente> · Global / Empresa · <nome> / Pessoa · <nome>". Sem nome
  no banco: "Empresa sem nome", "Contato sem nome", "Pessoa sem nome". Com `hideChannelSlug` (lib 0.14.0), o slug
  não aparece em texto, dica, `title` nem `aria-label`, e os diálogos de memória não citam o id dela. O nome gravado
  no Engramind também não cai no id (`channelLabel()`, configuração automática) e a configuração automática renomeia
  o canal antigo que tinha um ObjectId no nome.
- **Tempo real** (`components/AgentMemoryRealtime.tsx`): escuta o evento Pusher que o servidor já publica para o
  escopo (`ai-memories-updated` com o `escopo` do universo, `sales-agent-memories-updated`,
  `client-contact-memories-updated` do próprio cliente, `contact-memories-updated` no canal da conversa) e invalida,
  no `QueryClient` do escopo, `memories`, `channels` e `related-memories`.
- **Estilos**: o provider importa `@xyflow/react/dist/style.css` (dependência peer da lib) e o `globals.css` tem
  `@source` no `dist` da lib para o Tailwind gerar as classes dela. O canvas, as partículas e as transições internas do
  universo são da lib (React Flow); a entrada e a saída do bloco no CRM são com Framer Motion.

## Testes

`__tests__/helpers/fake-engramind.ts` (Engramind falso no `fetch`: só as rotas do contrato usadas;
outra → 405) e `__tests__/helpers/engramind-env.ts` (integração e coleções em memória).
`__tests__/features/engramind/`: `channels` (slugs e seleção), `memory-context` (ao vivo, 304, sujo,
cache, sem configuração), `memories-isolation` (global/empresa/contato e empresa A × B),
`pending-writes` (fila, idempotência, canal conferido) e `bootstrap-webhook` (os passos do CRM pelo motor do módulo, com a central em memória de `__tests__/helpers/module-runtime.ts`);
ZC-36: `universe-layout` (constante igual ao JSON aprovado, válida e determinística), `channel-labels` (nenhum
ObjectId nos rótulos), `scoped-proxy` (isolamento, lista fechada, permissões, tetos, auditoria), `related-memories`,
`AgentMemoryUniverseCard` e `agent-memory-realtime`; rotas em `__tests__/app/api/agent-memory.test.ts`.
Também `__tests__/features/sales-agent/{engine,client-contact-memories}.test.ts`.

## Agente Assistente (ZC-20)

- Segundo agente do app: `zaturno/agente-assistente` (nome = nome de exibição configurado no uso de IA `assistant`,
  "Agente Titania" por padrão; o slug nunca muda), com token próprio `assistantAgentToken` (segredo gerenciado,
  id em `engramind_state.assistantAgentTokenId`, mesma troca condicional do token do Agente Vendedor).
- Canais `zaturno/assistente/global`, `zaturno/assistente/empresas/<companyId>` e `zaturno/assistente/usuarios/<userId>`;
  assinaturas: o global (exata) e os prefixos `zaturno/assistente/empresas/*` e `zaturno/assistente/usuarios/*`
  (`inject`). Rede separada da do Agente Vendedor (nenhum prefixo alcança a outra).
- A configuração automática ganhou os passos **Agente Assistente**, **Canais e assinaturas do Agente Assistente** e
  **Token do Agente Assistente** (idempotentes). `ensureChannel`/`ensureSubscription` escolhem o agente pelo dono do
  canal (`agentOfChannel`); o contexto do turno (`getMemoryContext`) e as listagens aceitam o agente e a validação de
  seleção (`assertAssistantChannelSelection`). A fila de pendências entrega com o token do agente dono do canal (canal
  da pessoa: limite de 20 ativas). Detalhes em `assistant.md`.


## Agente Garimpeiro (ZC-50)

- Terceiro agente do app: `zaturno/agente-garimpeiro` ("Agente Garimpeiro", slug fixo), token pr\u00f3prio
  `garimpeiroAgentToken` (segredo gerenciado, id em `engramind_state.garimpeiroAgentTokenId`).
- Canais `zaturno/garimpeiro/global` e `zaturno/garimpeiro/empresas/<companyId>`; assinaturas: o global (exata) e o
  prefixo `zaturno/garimpeiro/empresas/*` (`inject`). Fora de `zaturno/empresas/*` e de `zaturno/assistente/*`
  (`parseGarimpeiroChannel`, `assertGarimpeiroChannelSelection`, `agentOfChannel` \u2192 `garimpeiro`).
- Configura\u00e7\u00e3o autom\u00e1tica: passos **Agente Garimpeiro**, **Canais e assinaturas do Agente Garimpeiro** e **Token do
  Agente Garimpeiro** (idempotentes).
- Universo nas telas: escopo `garimpeiro/global` na administra\u00e7\u00e3o (`integrations.ai.view`/`.edit`) e `garimpeiro` na
  empresa (`garimpeiro.view`; editar com `garimpeiro.configure` e todas as filiais), que mostra o global s\u00f3 em leitura
  (`writableChannels` no proxy). O turno l\u00ea os dois canais e grava pela ferramenta `lembrar`.
