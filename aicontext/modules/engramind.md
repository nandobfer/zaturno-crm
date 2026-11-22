# Módulo: Engramind — memórias do Agente Atendente (`src/features/engramind/`)

As memórias do Agente Atendente (global, por empresa e por contato) ficam no **Engramind** (ZC-2), a
rede de memórias usada também pelo Opex e pelo dndicas, consumida pela lib `@engramind/client`
(0.13.1) no **modo app**. O Engramind é a **fonte de verdade**; o Mongo guarda só a integração, o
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
- Aba **Rede de memórias** (`EngramindStatusPanel`): **Configuração automática** (passos com o
  resultado; "Executar/Repetir"), **Estado** (contexto disponível ou "indisponível desde …" com o
  motivo, última leitura com sucesso, token do agente, webhook) e **Pendências** (total, última
  entrega, falhas com "Descartar" confirmado e "Entregar agora"). Tempo real pelo evento
  `engramind-updated` (`{ type }`) no canal `private-integration-engramind`.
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
conversas e `client-contact-memories-updated` na ficha (o contato é conferido na empresa do canal).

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
| `GET /api/engramind/connection` | `integrations.engramind.view` |
| `POST /api/engramind/connection/bootstrap` | `integrations.engramind.edit` |
| `POST /api/engramind/pending-writes` (entregar agora) | `integrations.engramind.edit` |
| `DELETE /api/engramind/pending-writes/{id}` | `integrations.engramind.edit` |

As rotas de memórias continuam as mesmas (`/api/ai/memories/**`, `/api/{slug}/settings/sales-agent/memories/**`,
`/api/{slug}/conversations/{id}/contact-memories/**`, `/api/{slug}/clients/{id}/contact-memories/**`).

## Testes

`__tests__/helpers/fake-engramind.ts` (Engramind falso no `fetch`: só as rotas do contrato usadas;
outra → 405) e `__tests__/helpers/engramind-env.ts` (integração e coleções em memória).
`__tests__/features/engramind/`: `channels` (slugs e seleção), `memory-context` (ao vivo, 304, sujo,
cache, sem configuração), `memories-isolation` (global/empresa/contato e empresa A × B),
`pending-writes` (fila, idempotência, canal conferido), `bootstrap-webhook` e `EngramindStatusPanel`.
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

