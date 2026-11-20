# Contrato: APIs HTTP do CRM

Convenções (AGENTS.md, Smart Desk):

- Rotas em `src/app/api`; payloads validados por Zod (o mesmo schema usado pelo formulário);
  respostas `ApiResponse<T>` `{ success, data?, error?, code?, details? }` ou
  `PaginatedResponse<T>` (`pagination { page, limit, total, totalPages }`) / cursor
  (`{ items, nextCursor }`) em listas infinitas.
- **Rotas de empresa** `/api/{slug}/...`: Clerk (401) → `getCompanyContext(slug)` (404 genérico
  `{ success:false, error:"Não encontrado" }`) → permissão (403) → escopos declarados pelo
  recurso (`filial`, `carteira`) via `resolveScope`.
  `companyId` nunca vem do cliente.
- Cliente chama sem prefixo: `api.get('/acme/leads')`.
- Mutações críticas geram AuditLog (com `companyId`) e evento Pusher (ver
  [realtime.md](./realtime.md)).
- Permissões: [permissions-catalog.md](./permissions-catalog.md).

## Globais (fora de empresa)

| Método e rota | Permissão | Descrição |
|---|---|---|
| `GET /api/users/me` | autenticado | usuário, cargos, permissões efetivas, empresas vinculadas (id, slug, nome, logo, filiais) |
| `GET/POST /api/companies`, `GET/PATCH /api/companies/{id}` | `companies.view` / `companies.edit` | CRUD de empresas; valida slug reservado/único; troca de slug auditada; `entrada` (exatamente uma empresa) e `filialEntradaId` |
| `POST /api/companies/{id}/logo` | `companies.edit` | upload do logo (S3), retorna URL de exibição |
| `GET/POST /api/companies/{id}/branches`, `PATCH .../branches/{branchId}` | `companies.view` / `branches.edit` | filiais |
| `GET/POST /api/users`, `GET/PATCH /api/users/{id}` | `users.view` / `users.edit` | cópia do Smart Desk + `empresas[{companyId, filiais}]`; hierarquia de cargos |
| `GET/POST /api/roles`, `PATCH /api/roles/{id}`, `POST /api/roles/reorder` | `roles.view` / `roles.edit` | cópia do Smart Desk |
| `GET /api/audit-logs` | `audit.view` | filtros por empresa, entidade, usuário e período |
| `POST /api/pusher/auth` | autenticado | ver realtime.md |
| `/api/integrations/**`, `/api/routines/scheduler-tick` | cópia do Smart Desk | ver seção Integrações |

## Empresa — clientes e contatos

| Método e rota | Permissão | Descrição |
|---|---|---|
| `GET /api/{slug}/clients?busca&filial&vendedor&cursor` | `clients.view` | lista no escopo |
| `POST /api/{slug}/clients`, `PATCH .../clients/{id}` | `clients.edit` | documento único na empresa; filial da empresa |
| `GET /api/{slug}/clients/{id}` | `clients.view` | ficha: dados, contatos, lead, cotações, prévia da conversa, histórico, memórias |
| `POST/PATCH/DELETE /api/{slug}/clients/{id}/contacts[/{contactId}]` | `clients.edit` | um principal; celular padronizado |
| `POST/DELETE /api/{slug}/clients/{id}/memories[/{memoryId}]`, `POST .../memories/{memoryId}/restore` | `clients.memories` | máx. 8 ativas; remover arquiva |
| `GET /api/{slug}/clients/import/template` | `clients.import` | planilha modelo |
| `POST /api/{slug}/clients/import/validate` | `clients.import` | prévia: linhas `nova \| atualizacao \| erro` + motivo |
| `POST /api/{slug}/clients/import` | `clients.import` | grava só válidas; totais; auditoria |

## Empresa — funil e cotações

| Método e rota | Permissão | Descrição |
|---|---|---|
| `GET /api/{slug}/leads?filial&campanha&responsavel&periodo&interesseMin&campanhaEncerrada&busca&ordenar` | `funnel.view` | cards por coluna (campos de FR-023) + contagens e total "Em cotação"; desfechos em lista separada |
| `PATCH /api/{slug}/leads/{id}/move` `{ etapa, antesDe?, depoisDe?, motivoPerda? }` | `funnel.move` (+ `funnel.mark_lost`/`funnel.reopen`) | valida transição; atualiza `ordem`; LeadEvent |
| `PATCH /api/{slug}/leads/{id}/assign` `{ responsavelId \| null }` | `funnel.assign` | |
| `POST /api/{slug}/leads/assign-bulk` `{ leadIds[], responsavelId }` | `funnel.assign_bulk` | |
| `POST /api/{slug}/leads/round-robin/preview` → `{ total }`; `POST .../round-robin` `{ vendedores[] }` | `funnel.round_robin` | só leads sem responsável no escopo |
| `PATCH /api/{slug}/leads/{id}/interest` `{ interesse }` | `funnel.move` | limitado pela regra |
| `GET /api/{slug}/leads/{id}/events` | `funnel.view` | histórico |
| `GET /api/{slug}/offers/quotable?clientId` | `quotes.edit` | ofertas ativas, vigentes, da filial do cliente |
| `POST /api/{slug}/leads/{id}/quotes`, `PATCH .../quotes/{quoteId}` | `quotes.edit` | itens de ofertas ativas; preço congelado; primeira cotação → `venda_quente` |

## Empresa — atendimento

| Método e rota | Permissão | Descrição |
|---|---|---|
| `GET /api/{slug}/conversations?filtro=todas\|nao_lidas\|cotacoes\|janela_expirada&busca&filial&responsavel&cursor` | `conversations.view` | lista no escopo |
| `GET /api/{slug}/conversations/{id}/timeline?cursor` | `conversations.view` | mensagens + eventos intercalados |
| `POST /api/{slug}/conversations/{id}/messages` `{ tipo: "text", texto } \| { tipo: "template", nome, parametros }` | `conversations.reply` / `conversations.send_template` | guardas de FR-035; resposta otimista no cliente |
| `POST /api/{slug}/conversations/{id}/messages/{messageId}/retry` | `conversations.reply` | nova tentativa, mesma mensagem |
| `POST /api/{slug}/conversations/{id}/take`, `.../release` | `conversations.take` | só quem assumiu devolve |
| `POST /api/{slug}/conversations/{id}/read` | `conversations.view` | zera não lidas do usuário |
| `POST /api/{slug}/contacts/{contactId}/conversation` | `conversations.send_template` | iniciar conversa (só template) |
| `POST /api/{slug}/clients/{id}/opt-out` | `conversations.opt_out` | opt-out manual |
| `POST /api/{slug}/contacts/{contactId}/link` `{ clientId } \| { novoCliente: {...} }` | `clients.edit` | vincula contato não identificado a cliente existente ou novo; preserva conversa; não cria lead (FR-019); auditado |
| `GET /api/{slug}/templates` | `conversations.send_template` | **depende do orquestrador**: responde `{ disponivel: false, motivo }` até existir |

## Empresa — campanhas e ofertas

| Método e rota | Permissão | Descrição |
|---|---|---|
| `GET /api/{slug}/campaigns?periodo&status` | `campaigns.view` | lista com métricas e ações permitidas |
| `POST /api/{slug}/campaigns`, `PATCH .../campaigns/{id}` | `campaigns.edit` | rascunho/agendada apenas |
| `POST /api/{slug}/campaigns/audience-preview` `{ segmento }` | `campaigns.edit` | público estimado + régua de exclusão (ordem de FR-052) |
| `POST /api/{slug}/campaigns/{id}/schedule-preview` | `campaigns.edit` | plano de envio dia a dia |
| `POST /api/{slug}/campaigns/{id}/{submit\|approve\|return\|withdraw}` | `campaigns.submit` / `campaigns.approve` | transições de data-model; quem submeteu não aprova |
| `POST /api/{slug}/campaigns/{id}/{start\|pause\|resume\|abort}` | `campaigns.dispatch` / `campaigns.abort` | **depende do orquestrador**: 409 `{ code: "DEPENDENCIA_ORQUESTRADOR" }` até existir |
| `POST /api/{slug}/templates` | `campaigns.templates.create` | **depende do orquestrador** (idem) |
| `GET /api/{slug}/offers?busca&tipo&status&vigencia` | `offers.view` | + data da última carga |
| `GET /api/{slug}/offers/{id}` | `offers.view` | com campanhas vinculadas |
| `GET .../offers/import/template`, `POST .../offers/import/validate`, `POST .../offers/import` | `offers.import` | mesmo fluxo da importação de clientes; reimportar atualiza por `codigoExterno` |

## Empresa — dashboard

| Método e rota | Permissão |
|---|---|
| `GET /api/{slug}/dashboard/my-day` | `dashboard.view` |
| `GET /api/{slug}/dashboard/my-results?periodo&campanha` | `dashboard.view` |
| `GET /api/{slug}/dashboard/team?periodo&filial` | `dashboard.team` |
| `GET /api/{slug}/dashboard/results?periodo&campanha&filial` | `dashboard.results` |
| `GET /api/{slug}/dashboard/base?periodo&filial` | `dashboard.base` |
| `GET /api/{slug}/dashboard/campaigns?periodo&campanha&filial` | `dashboard.campaigns` (+ `.costs`) |

Todas as respostas do dashboard com período trazem `{ valor, anterior, tendencia: "alta" | "baixa"
| "estavel" | "sem_base" }` por indicador.

## Integrações e rotinas (cópia do Smart Desk, globais)

`GET /api/integrations`, `GET/PATCH /api/integrations/{id}`, `POST /api/integrations/{id}/test`
(NDJSON), `GET /api/integrations/{id}/logs?after&limit`, `GET /api/integrations/{id}/openapi`,
`POST /api/integrations/{id}/explore`, `POST /api/integrations/crons/jobs/{jobId}/run`,
`GET|POST /api/routines/scheduler-tick` (Bearer `CRON_SECRET` ou segredo da integração
`crons`). Permissões e comportamento idênticos ao `aicontext/modules/integrations.md` do Smart Desk.

## Públicas (fora do Clerk) — documentadas na especificação OpenAPI do CRM

| Rota | Autenticação | Descrição |
|---|---|---|
| `POST /api/mcp` (e `GET` com o mesmo token) | Bearer `incomingToken` da integração do orquestrador | tools inbound — ver [orchestrator.md](./orchestrator.md) |
| `GET /api/openapi.json` | pública | especificação OpenAPI 3.1 gerada dos schemas Zod (`buildPublicApiSpec`) |
| `GET /api/docs` | pública | Swagger UI |
| `GET|POST /api/routines/scheduler-tick` | Bearer cron | fora da especificação (`PUBLIC_ROUTES_OUTSIDE_SPEC`), como no Smart Desk |

Teste de contrato (cópia do Smart Desk): falha se uma rota pública do `middleware` não estiver na
especificação nem em `PUBLIC_ROUTES_OUTSIDE_SPEC`.
