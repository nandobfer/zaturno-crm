# Research: CRM Multiempresa de Marketing e Campanhas

**Feature**: `001-crm-multiempresa` | **Date**: 2026-09-25 | **Plan**: [plan.md](./plan.md)

Fontes usadas: `AGENTS.md` e constituição 1.2.0 deste repositório; código, `package.json` e
`aicontext/` do Smart Desk (`references/smart-desk`, somente leitura); protótipo da PO
(`references/prototipo`, somente visual/regras); MCP `assistente-zaturno-docs` (guias `overview`,
`business-rules`, `mcp-outbound`, lista de tools). Nenhum contrato do orquestrador foi copiado:
onde este documento cita comportamento do orquestrador, a fonte é o MCP em execução.

Regra de desempate definida pelo usuário para todo o plano: **arquitetura e padrões de código vêm
do Smart Desk; regras de negócio, disposição, posicionamento e cores vêm do protótipo.**

---

## R1. Bootstrap: copiar a base do Smart Desk

**Decision**: iniciar o repositório copiando a base genérica do Smart Desk (configuração, shell,
infraestrutura, componentes e testes genéricos), remapeando `src/core/*` para `src/lib/*` e
`src/components/*` (AGENTS.md proíbe `src/core` neste projeto) e removendo tudo que é domínio do
Smart Desk.

| Origem (Smart Desk) | Destino (CRM) | Observação |
|---|---|---|
| `package.json` (scripts, `packageManager: pnpm@11.4.0`), `tsconfig.json` (alias `@/*`), `next.config.ts` (`output: standalone`, `APP_VERSION`), `eslint.config.mjs`, `postcss.config.mjs`, `components.json`, `vitest.config.ts`, `Dockerfile` (node:22-alpine, multi-stage), `docker-compose.yml` (perfis `app`/`app-dev`), `vercel.json`, `pnpm-workspace.yaml` (só `allowBuilds`) | raiz | `components.json` passa a apontar `ui → @/components/ui`, `utils → @/lib/utils`, `hooks → @/hooks`; versão inicial `0.1.0` |
| `src/core/database/db.ts` + `src/lib/db/index.ts` (dbConnect + migrações no boot) | `src/lib/db/connection.ts` + `src/lib/db/index.ts` | mesmo mecanismo `_migrationsDone` |
| `src/lib/db/migrations/index.ts` | `src/lib/db/migrations/index.ts` | só migrações do CRM + integrações |
| `src/lib/logger.ts` (Pino) | `src/lib/logger.ts` | `service: "crm"`; `companyId` nos bindings |
| `src/lib/db/models/AuditLog.ts`, `plugins/audit.plugin.ts`, `utils/auditSnapshot.ts` | `src/lib/db/...` | AuditLog ganha `companyId` (opcional, indexado; ausente = evento global) |
| `src/core/types/common.ts` (`ApiResponse`, `PaginatedResponse`) | `src/lib/types/api.ts` | um único formato (o Smart Desk tem dois; aqui fica só o de `common.ts`) |
| `src/core/utils/{index,api,storage}.ts` | `src/lib/utils.ts` (`cn`), `src/lib/api.ts` (axios `/api`), `src/lib/browser-storage.ts` | |
| `src/core/ui/*` (shadcn new-york) | `src/components/ui/*` | sem `layout/sidebar|topbar` legados |
| `src/core/email/mailer.ts`, `src/core/storage/s3.ts` | `src/lib/email/mailer.ts`, `src/lib/storage/s3.ts` | S3 ganha helper de chave `companies/{companyId}/...` |
| `src/lib/pusher/*` (server, client com `acquireChannel`, `public-config`, `PusherConfigBridge`) | `src/lib/pusher/*` | |
| `src/lib/react-query/QueryProvider.tsx` | idem | mesmos defaults (staleTime 60 s, mutations sem retry) |
| `src/features/layout/*` (DashboardShell, Header, Sidebar, RouteGuard, `useDashboardMenu`, `route-permissions`) | `src/features/layout/*` | sem tickers, clima, "ver como"/simulação; menu do CRM; `motion.main[data-dashboard-content]` preservado (usado pelas Integrações) |
| `src/features/cadastros/*` (CadastroHeader/FilterCard/TableCard/Skeleton, TableAction, StatusPill, `useUrlFilters`, motion presets, AuditLogTab) | `src/features/cadastros/*` | evento `crm:url-filters-change` |
| `src/features/painel/components/AnimatedNumber.tsx` | `src/components/motion/AnimatedNumber.tsx` | |
| `src/features/pricing/hooks/useSpreadsheetImportWorkflow.ts` + `SpreadsheetImportPreviewDialog` + `SpreadsheetImportExportControls` + `utils/spreadsheet.ts` | `src/features/spreadsheet-import/*` | ampliado com classificação nova/atualização/erro (R12) |
| `src/features/users`, `roles` (telas de usuários e cargos, `useCurrentUser`, `usePermissions`), `src/app/api/{users,roles}` | `src/features/{users,roles}` | usuários ganham vínculos por empresa (R4) |
| Módulo de Integrações completo (R10) | `src/lib/integrations`, `src/features/integrations`, rotas | |
| `__tests__/setup.ts`, `__tests__/helpers/*` | `__tests__/...` | mesmo setup (mock de `@/lib/integrations/store`) |

Removidos na cópia: `@google/genai`, `@tiptap/*`, `@trigger.dev/sdk`, `next-cloudinary`, `jspdf*`,
`emoji-picker-react`, `react-media-recorder`, `react-markdown`, `react-hot-toast`, `dayjs`,
`next-themes`, Jest, `terminal-kit`, `ts-node`; tudo de negociações, pricing, market, painel,
tradeslip, chat, flow, reports, notificações e o módulo WhatsApp de IA. Referências "Smart Desk"
hardcoded são renomeadas (logger, chave de tema `crm-theme`, evento de filtros, rodapé, `not-found`,
título, logo).

**Rationale**: o Smart Desk está em produção, com padrões validados pelos usuários; copiar reduz
risco e acelera. O remapeamento de pastas cumpre o AGENTS.md.

**Alternatives considered**: `create-next-app` + shadcn do zero (descartado: reimplementaria padrões
já validados); extrair um "starter" compartilhado (descartado: fora do escopo e não pedido).

---

## R2. Versões da stack

**Decision**: mesmas versões declaradas no Smart Desk: next `16.1.4`, react/react-dom `19.2.3`,
typescript `^5`, tailwindcss `^4`, `@clerk/nextjs ^6.36` (+ `@clerk/localizations`), mongoose
`^9.1`, zod `^4.3`, `@tanstack/react-query ^5.90`, `@tanstack/react-virtual ^3.14`, framer-motion
`^12.34`, `@dnd-kit/core ^6.3`, `@dnd-kit/sortable ^10`, `@dnd-kit/utilities ^3.2`, pusher `^5.3`,
pusher-js `^8.4`, sonner `^2`, lucide-react `^0.563`, date-fns `^4.3`, react-hook-form `^7.71`,
`@hookform/resolvers ^5.2`, pino `^10.3`, axios `^1.13`, fuse.js `^7.1`, xlsx `^0.18.5`,
react-dropzone `^15`, `@aws-sdk/client-s3` + `s3-request-presigner ^3.974`, nodemailer `^7`,
`@xterm/xterm ^6` + `addon-fit ^0.11` + `addon-search ^0.16`, `@modelcontextprotocol/sdk ^1.29`,
vitest `^2.1.9`, `@testing-library/react ^16.3`, jsdom, eslint `^9`. Swagger
UI via unpkg (versão fixa), como no Smart Desk (não é dependência npm).

**Rationale**: mesma base = código copiado funciona sem adaptação de API.

**Alternatives considered**: atualizar tudo para a última versão (descartado para o bootstrap;
atualizações vêm depois, em tarefa própria).

---

## R3. Empresa pela URL: roteamento e resolução

**Decision**:

- Páginas do CRM em `src/app/[slug]/...`; o `layout.tsx` de `[slug]` chama
  `getCompanyContext(slug)` (server, memoizado por requisição com `React.cache`) e `notFound()` em
  qualquer falha (slug inexistente, empresa inativa, usuário sem vínculo). A página 404 é a
  `not-found.tsx` raiz, genérica.
- APIs de empresa em `src/app/api/[slug]/...`, com o mesmo `getCompanyContext` + guardas de
  permissão. Ordem: autenticação (401) → empresa (404, corpo genérico) → permissão (403) → escopo
  de filial.
- Áreas globais: `/administracao/*` (empresas e filiais, usuários, cargos, auditoria, integrações),
  `/profile`, `/sign-in`, `/sign-up`; APIs globais em `/api/{companies,users,roles,integrations,
  audit-logs,pusher,webhooks,routines,mcp,openapi.json,docs}`.
- **Slugs reservados**: todo segmento estático de primeiro nível de `src/app` e `src/app/api`
  (lista em `src/lib/companies/reserved-slugs.ts`); um teste varre o sistema de arquivos e falha se
  um segmento novo não estiver na lista. Slug: `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$`.
- `/` redireciona para a última empresa acessada (`User.ultimaEmpresaId`, gravado por
  `touchLastCompany`) se ainda houver acesso; senão para a primeira empresa vinculada; sem
  nenhuma, estado vazio pt-BR.
- Troca de empresa = `router.push('/{outroSlug}')`; o seletor lista só empresas com vínculo.

**Rationale**: um domínio e um deploy (constituição III); `React.cache` evita consultas repetidas
entre layout, página e componentes server.

**Alternatives considered**: `/api/companies/[slug]/...` (evita slugs reservados na API, mas
diverge do exemplo normativo do AGENTS.md `api.get('/acme/campaigns')`); subdomínios (descartado
pela constituição).

---

## R4. Usuários, vínculos com empresa/filial e Clerk

**Decision** (revisada em 2026-09-26): sem webhook do Clerk e sem "primeiro usuário vira
Administrador".

- **Atribuições no Clerk** (padrão do `@nandobfer/perfix` 0.2+): cargos e vínculos
  `empresas: [{ companyId, filiais }]` ficam no `publicMetadata.zaturno` do usuário, lidos da claim
  do token de sessão (`{"zaturno": "{{user.public_metadata.zaturno}}"}`), com fallback pela Backend
  API (cache 30 s). Definições de cargos seguem no Mongo.
- **Perfil no Mongo** (`users`: `authId`, nome, e-mail, ativo, `ultimaEmpresaId`); o `_id` é o
  id de responsável nos dados de negócio.
- **Primeiro admin**: `npx tsx scripts/bootstrap-admin.ts` (Clerk + Mongo, idempotente, como o
  script do Smart Desk). Sem entrada no `package.json`.
- **Novos usuários**: convite do Clerk por e-mail com as atribuições no metadado do convite; perfil
  pendente (`pendente:{email}`) vinculado no primeiro acesso autenticado. Desativar = ban no Clerk.
- Escopo `filial` restrito sem filial vinculada naquela empresa → escopo vazio (nunca global).

**Rationale**: decisão do usuário (permissões nos metadados do Clerk por padrão, com opt-out na
biblioteca para store próprio); dispensa webhook público e sincronização; o admin inicial é
explícito e auditável.

**Alternatives considered**: webhook svix + cargos no Mongo como no Smart Desk (recusado pelo
usuário); só cargos no Clerk e vínculos no Mongo (autorização em dois lugares); `privateMetadata`
(exigiria chamada à API por requisição).

---

## R5. Permissões: `@nandobfer/perfix` (repositório próprio, dentro do escopo)

**Decision**:

- **Repositório**: `Zaturno-Projetos/zaturno-permissions` no GitHub, criado e entregue **nesta
  implementação**. Desenvolvido localmente em `zaturno-permissions/` (clone gitignored na raiz do
  CRM). Biblioteca TypeScript estrita, ESM + tipos (`tsup`), testes Vitest próprios, CI no GitHub
  Actions (lint, tipos, testes e verificação de que o `dist/` versionado está atualizado). **Sem
  registry**: o `dist/` compilado é versionado no repositório e cada versão é uma tag `vX.Y.Z`
  (com `package.json` apontando `main`/`types`/`exports` para `dist/`).
  Subpaths: `@nandobfer/perfix` (núcleo puro, sem dependências), `@nandobfer/perfix/server`
  (fábricas de guardas, agnósticas de framework), `@nandobfer/perfix/react` (provider e hooks;
  React como peer opcional). Nada de Mongoose, Clerk ou Next.js no pacote.
- **Conteúdo copiado do Smart Desk e generalizado**: tipos da árvore (`PermissionLeafDef`,
  `PermissionBranchDef`, `viewKey`, `sensitive`), `defineCatalog` (deriva chaves, metadados,
  `resolveGrants`, `requiredViewFor`, `normalizePermissionDependencies`), `permission-set` (união dos
  cargos ativos, `*`, `hasPermission/Any/All`, interseção para "ver como"), `role-hierarchy`,
  `grant-guard` (hierarquia e chaves sensíveis).
- **Escopos generalizados** (substituem o `branch-scope` fixo do Smart Desk):
  - A aplicação declara as **dimensões de escopo** com `defineScopes({ filial: {...}, carteira:
    {...} })`; cada dimensão tem nome, rótulo e estratégia de combinação entre cargos
    (`restrictive` — restrição vence, padrão, como no Smart Desk — ou `permissive`).
  - Cada **grupo do catálogo** declara os escopos que se aplicam a ele (`scopes: ['filial',
    'carteira']`); herdado pelos filhos.
  - Cada **cargo** guarda `escopos: string[]` (dimensões que restringe).
  - Os **valores** vêm de um resolvedor da aplicação por dimensão, que recebe o contexto (ex.:
    empresa acessada) e o usuário: `filial → filiais do vínculo na empresa`,
    `carteira → [userId, null]`.
  - `resolveScope(auth, viewKey)` devolve, por dimensão aplicável, `{ kind: 'global' }`,
    `{ kind: 'values', values }` ou `{ kind: 'none' }` (sem a permissão de ver); `isEmptyScope` é
    verdadeiro se alguma dimensão restrita tem lista vazia. Dimensão não declarada pelo recurso é
    ignorada. O pacote não monta consultas: a aplicação traduz o resultado (no CRM,
    `src/lib/permissions/scope-query.ts` → filtro Mongo `filialId $in`, `responsavelId $in`).
  - Novos escopos entram só na aplicação (FR-010a).
- **No CRM**: `src/lib/permissions/{catalog.ts,scopes.ts,bootstrap-roles.ts,scope-query.ts}`,
  modelos `Role` (com `escopos`) e `RoleHierarchy`, e `src/lib/auth/server.ts` (`getAuthContext`,
  `getCompanyContext`, `requirePermission`) ligando Clerk + empresa ao pacote. As permissões
  `*.view_all` deixam de existir: "ver tudo" = cargo sem restrição de carteira.
- **Atribuições (0.2)**: `AssignmentStore` com padrão no Clerk (`@nandobfer/perfix/clerk`:
  `createClerkAssignmentStore`, `createClerkAccessControl`, `readAssignmentFromClaims`) e opt-out
  com store próprio (`createAccessControl({ roles, assignments })`).
- **Consumo**: dependência git por tag no `package.json` do CRM —
  `"@nandobfer/perfix": "git+ssh://git@github.com/Zaturno-Projetos/zaturno-permissions.git#v0.2.1"` —; o
  pnpm baixa o repositório já com o `dist/`, sem etapa de build nem `prepare`. Sem `NPM_TOKEN`,
  sem `.npmrc` e sem GitHub Packages. O repositório é privado: Docker e Vercel usam uma **deploy key
  SSH somente leitura** do repositório, em base64 em `ZATURNO_PERMISSIONS_DEPLOY_KEY_B64` (`.env` e
  variável da Vercel), aplicada por `scripts/install-with-deploy-key.sh` apenas durante o
  `pnpm install` (BuildKit secret `deploy_key` no Docker, `installCommand` na Vercel), com
  `known_hosts` fixo nas chaves oficiais do GitHub e `-F /dev/null`. Deploy key em vez de token:
  não depende de uma pessoa nem expira. Atualizar = nova tag no pacote e
  troca da tag no CRM. O clone local em `zaturno-permissions/` serve para desenvolver o pacote; para
  testar antes da tag, `pnpm link ./zaturno-permissions` local, sem versionar o link. Tag `v0.1.0`
  antes das telas de cargos.

**Rationale**: pedido do usuário (repositório próprio, escopos genéricos e múltiplos definidos
pela aplicação; `dist/` versionado e clonado, sem registry nem token — decisão do usuário);
`file:` para pasta gitignored quebraria CI, Docker e Vercel.

**Alternatives considered**: escopo fixo de filial + permissões `view_all` (descartado pelo
usuário); workspace pnpm (proibido: sem monorepo); GitHub Packages com `NPM_TOKEN` (recusado pelo
usuário); `file:./zaturno-permissions` (exigiria clone no build do Docker e da Vercel).

---

## R6. Tema por empresa

**Decision**: `Company.cores = { primaria, secundaria? }` em hex; o layout de `[slug]` injeta
`style` com variáveis CSS (`--primary`, `--primary-foreground`, `--ring`, `--sidebar-primary`…)
convertidas para o formato de `globals.css`. `*-foreground` é calculado por contraste WCAG (≥ 4,5:1
com branco ou quase-preto); cor que não atinge contraste em nenhum dos dois cai na identidade
neutra. Logo em S3 (`companies/{companyId}/logo-{timestamp}.{ext}`, PNG/SVG/WebP ≤ 1 MB), exibido por
URL assinada de longa duração renovada no servidor ou por URL pública, conforme o bucket
(configuração da integração de armazenamento). Cores semânticas de estado (etapas do funil,
SLA, janela 24h) são tokens fixos tirados do protótipo, independentes da marca.

**Rationale**: FR-003 + edge case de contraste; Smart Desk já usa tokens HSL no `globals.css`.

**Alternatives considered**: Tailwind config por empresa em build (impossível: empresas são
dados em runtime).

---

## R7. Funil (kanban) e ordem dos cards

**Decision**: `Lead` com `etapa` (`prospeccao | lead | venda_quente | convertido | perdido |
opt_out`) e `ordem` (número; novo card entra no topo com `min − 1024`; soltar entre A e B usa a
média; rebalanceamento da coluna quando a diferença < 1e-6). Movimentação por
`PATCH /api/{slug}/leads/{id}/move` com `{ etapa, antesDe?, depoisDe? }`, resposta otimista
(TanStack Query) e reversão animada; regra de validação no servidor (transições permitidas,
Convertido só manual, Perdido exige motivo, cotação só em venda_quente/convertido). Arrastar com
`@dnd-kit/core` + `sortable` + `DragOverlay`, animado com Framer Motion (referência:
`MarketStatusProducts.tsx` do Smart Desk, único arquivo que combina os dois). Colunas virtualizadas
com TanStack Virtual acima de 50 cards. Concorrência: última gravação vence; evento Pusher
reposiciona o card nos outros clientes com animação.

**Rationale**: FR-018–FR-027, SC-003/SC-004; ordem estável só por ação do usuário (FR-024).

**Alternatives considered**: lexorank string (mais complexo sem ganho no volume); ordenar por
data (viola FR-024).

---

## R8. Atendimento e o orquestrador (WhatsApp)

**Decision**:

- **Um único sistema no orquestrador** (`systemId` configurável na integração, padrão `crm`),
  com manifest cadastrado pelo administrador do orquestrador. O orquestrador usa um único número
  WhatsApp para todos os sistemas (guia `business-rules`), então **todas as empresas compartilham
  o número**. Tudo que envolve múltiplos números (número por empresa no cadastro, escolha do
  número na campanha, roteamento de entrada por número) aparece como "Em desenvolvimento"
  (FR-044c) até o orquestrador evoluir.
- **Inbound** (`POST /api/mcp`, copiado do Smart Desk: URL/token de entrada da integração,
  comparação em tempo constante, rejeitar também o `GET` sem token — correção em relação ao Smart
  Desk, que não checa o token no `GET`):
  - `resolve_user_access`: `allowed` para qualquer número válido do canal (contato conhecido,
    inclusive em opt-out, ou desconhecido — FR-044a), desde que exista empresa de entrada ativa;
    `denied` só quando o CRM não tem nenhuma empresa ativa. Papel devolvido: `cliente`
    (capacidade `atendimento`).
  - `process_inbound_message`: resolve a empresa/contato (R9) — criando contato não identificado
    quando necessário —, deduplica pelo id da mensagem do
    canal (índice único), grava a mensagem, atualiza janela 24h/não lidas, aplica a regra de
    opt-out e consentimento (FR-039/FR-040) **antes** de qualquer outra coisa, move Prospecção →
    Lead na primeira resposta, dispara eventos Pusher e responde `no_reply` — exceto a
    confirmação de descadastro, que volta como `reply` com texto. Atendimento é humano (FR-044).
- **Outbound**: `OrchestratorGateway` copiado do Smart Desk (MCP SDK, `StreamableHTTPClientTransport`,
  Bearer, `submit_outbound_message`, validação da resposta). A mensagem é criada com status
  `enviando` antes da chamada; `dispatch.status = sent` → `enviada` (com `providerMessageId`);
  `failed` → `falha` com opção de reenviar (novo `idempotencyKey`, sem duplicar a mensagem na
  conversa). Tempo-limite de 30 s → `falha`.
- **Status entregue/lida** (FR-034): o orquestrador só informa `sent`/`failed` no despacho; não há
  retorno posterior. Os checks "entregue" e "lida" ficam dependentes do orquestrador e **não são
  simulados** (FR-060).
- **Indicador "digitando" do cliente** (FR-031): o canal não o entrega ao CRM; não é exibido nem
  simulado até existir no orquestrador.
- **Templates** (FR-035, FR-054, FR-055): o envio de template existe (`type: template`, idioma
  `pt_BR`, parâmetros por ordem de chave). Listagem de templates aprovados, criação e
  acompanhamento de aprovação **não existem** no orquestrador: telas mostram o estado
  "Em desenvolvimento — depende do orquestrador" e nenhuma lista simulada. A tela de criação de
  template é construída (formulário e prévia); o botão de submeter fica "Em desenvolvimento". As
  contas de WhatsApp são da empresa e serão cadastradas no orquestrador.
- **Disparo de campanha em lote, agendamento, pausa e aborto**: não existem no orquestrador e a
  constituição proíbe fazê-los com o agendador do CRM. O ciclo de vida vai até **Agendada**;
  "Iniciar disparo", pausar, retomar e abortar ficam desabilitados com a explicação da
  dependência, atrás de uma porta `CampaignDispatchPort` com um adaptador indisponível. Como
  **apenas o disparo cria leads** (FR-019), o funil nasce vazio e mostra a entrada como "Em
  desenvolvimento"; métricas de disparo (campanhas e dashboard) também. Testes do funil usam
  fixtures, nunca dados simulados na interface.
- **Botões**: sempre `interactive_buttons` (AGENTS.md seção 7).

**Rationale**: contrato atual do MCP; constituição VI (dependências explícitas, sem simulação).

**Alternatives considered**: CRM disparar campanhas chamando `submit_outbound_message` em loop
com o agendador interno (proibido pela constituição 1.2.0 e pelo FR-096).

---

## R9. Qual empresa recebe a mensagem de um número

**Decision**: com um único número para todas as empresas, o inbound escolhe a conversa assim:

1. Conversa com outbound mais recente para esse número (campanha ou atendimento) entre as
   empresas ativas.
2. Senão, conversa com atividade mais recente.
3. Senão, contato conhecido mais recente (cria a conversa).
4. Senão (**número desconhecido**, FR-044a): cria um contato não identificado (`clientId: null`,
   `celular`, `nomeExibicao` do canal) e a conversa na **empresa de entrada** (`Company.entrada =
   true`, exatamente uma; a primeira empresa criada é a padrão; troca auditada), com a filial de
   entrada da empresa se configurada, senão sem filial (visível só para quem não restringe filial).

A escolha fica registrada na mensagem (`roteamento: { motivo, candidatos }`); um contato em
opt-out numa empresa não é afetado nas outras. Vincular o contato não identificado a um cliente
(existente ou novo, `POST /api/{slug}/contacts/{id}/link`) preserva conversa e histórico, aplica
a filial do cliente e **não cria lead** (lead só nasce por disparo de campanha, FR-019). Quando
existir conta de WhatsApp por
empresa no orquestrador, o número de destino passa a decidir a empresa antes destas regras.

**Rationale**: o orquestrador identifica só `channel + channelUserId`; o cliente responde, na
prática, a quem falou por último.

**Alternatives considered**: perguntar ao cliente qual empresa (piora a experiência do cliente
final e exige robô, fora do escopo); descartar números desconhecidos (recusado pelo usuário);
caixa global sem empresa (dado de negócio sem `companyId`, contraria a constituição).

---

## R10. Integrações: cópia do Smart Desk

**Decision**: copiar integralmente `src/lib/integrations/*` (catalog, config, store, debug,
log-format, runtime, schedule), `src/lib/crypto/secretBox.ts`, `src/features/integrations/**`
(services, schema, testers, scheduler, openapi explorer, componentes, hooks), páginas
`/administracao/integracoes` e `[id]`, rotas `/api/integrations/**`, `/api/routines/scheduler-tick`,
`/api/openapi.json`, `/api/docs`, `/api/mcp`, os quatro modelos (`integration_configs`,
`integration_statuses`, `integration_logs` com TTL 48 h, `integration_cron_jobs`), as migrações
`seed-integrations-from-env` e `repair-integration-indexes`, `src/features/routines/utils/cron-auth.ts`
e os testes correspondentes.

Ajustes obrigatórios de cópia:

- Catálogo: `whatsapp_orchestrator` (`systemId` padrão `crm`), `pusher`, `smtp`, `storage_s3`,
  `crm_api` (ex-`smartdesk_api`, `managedSwaggerPath`, **sem** campo de token de exportação e sem a
  migração `move-smartdesk-token-to-public`), `crons`; `linx` e `agents` como entradas
  `status: "em_desenvolvimento"` (nova propriedade do catálogo: sem campos, sem tester, sem ações,
  só `.view`). Removidos `broadcast`, `sap_middleman`, `rfc_tradeslip`, `weather`, `smartdesk_api`
  e seus testers/adapters, `x-sap-authorization` de `FORBIDDEN_HEADERS`.
- Adaptador do explorador `crm_api`: base = URL interna; credencial = token de entrada do
  orquestrador (o único endpoint público por token é o MCP).
- `DEFAULT_CRON_JOBS` só com `integrations-health-check` (5 min); `scheduler-tick` e
  `instrumentation.ts` sem `dispatchDueNotifications`.
- Canal Pusher `private-integration-{id}` autorizado pela `viewKey` (global, permitido pela
  constituição 1.2.0).
- `IntegrationDetailPage` (489 linhas) é decomposto em subcomponentes para respeitar ~200 linhas,
  sem mudança de comportamento; `useScrollViewportHeight`/`useMaximizedFrame` dependem de
  `[data-dashboard-content]`, preservado no shell.
- Hooks trocam `axios` cru com prefixo `/api` pelo axios do projeto sem prefixo (AGENTS.md).

**Rationale**: decisão do usuário (cópia sem diferença) + constituição 1.2.0 (agendador com
variante Vercel).

**Alternatives considered**: nenhuma (decisão explícita do usuário).

---

## R11. Tempo real (Pusher): canais e eventos

**Decision**: canais privados por empresa e subdivididos por filial, espelhando o padrão do Smart
Desk (`private-branch-*` + `private-admin-*`):

- `private-company-{companyId}-all` — quem tem escopo global na empresa;
- `private-company-{companyId}-branch-{branchId}` — quem tem a filial no escopo;
- `private-company-{companyId}-conversation-{conversationId}` — conversa aberta (mensagens);
- `private-user-{userId}` — atribuições ao próprio usuário;
- `private-integration-{id}` — global, integrações.

O servidor publica cada evento no canal `all` e no canal da filial do registro (um `trigger` com
até 100 canais). Payload mínimo (`{ id, companyId?, etapa?, ... }`, sem dados pessoais); o cliente
invalida/atualiza o cache. Autorização em `/api/pusher/auth` repete empresa (pelo `companyId` do
nome do canal, conferido contra os vínculos do usuário), permissão e escopo. Reconexão: hook
comum `useRealtimeConnection` observa `pusher.connection` (`state_change`), mostra aviso discreto
quando cai e refaz as consultas afetadas ao voltar para `connected` — o Smart Desk não tem isso, é
acréscimo exigido pelo AGENTS.md. Contrato em [contracts/realtime.md](./contracts/realtime.md).

**Rationale**: impede que vendedor restrito receba eventos de outras filiais; SC-013.

**Alternatives considered**: um canal por empresa com filtro no cliente (vaza ids de outras
filiais).

---

## R12. Importação de planilhas

**Decision**: reaproveitar `useSpreadsheetImportWorkflow` + diálogo de prévia do Smart Desk e
acrescentar a **validação no servidor em modo simulação** (`POST .../import/validate`, que o Smart
Desk já tem para portos) devolvendo cada linha como `nova | atualizacao | erro` (com motivo),
porque a classificação exige consultar o banco (documento existente, filial da empresa). A
confirmação (`POST .../import`) revalida, grava só as válidas com `bulkWrite` e registra auditoria
com totais. Modelos: clientes+contatos numa planilha (uma linha por contato; colunas do cliente
repetidas) e ofertas numa planilha (uma linha por item). Limite: 5.000 linhas por arquivo.
Permissões próprias `clients.import` e `offers.import`.

**Rationale**: FR-017a/FR-074; o Smart Desk valida fretes só no cliente, insuficiente para
"atualização" vs "nova".

**Alternatives considered**: validação só no cliente (não classifica atualização com segurança).

---

## R13. Horário comercial, SLA e filas do "Meu dia"

**Decision**: módulo puro `src/features/conversations/utils/business-time.ts` (fuso
`America/Sao_Paulo`, seg–sex 08:00–18:00, sem feriados neste escopo) com `businessMinutesBetween`,
`addBusinessDays`; as filas de FR-046 são calculadas por agregação sobre campos desnormalizados da
conversa (`ultimaMensagemClienteEm`, `ultimaMensagemNossaEm`, `vez: cliente|nos`,
`assumidaEm`, `primeiraRespostaEm`, `janelaExpiraEm`) mantidos a cada mensagem/evento. A
classificação "mais urgente" de "Próximas ações" é uma função pura testada.

**Rationale**: consultas rápidas no dashboard (SC-010) sem job em background.

**Alternatives considered**: rotina agendada que recalcula filas (desnecessária; derivável na
consulta).

---

## R14. Dashboard

**Decision**: endpoints por aba (`GET /api/{slug}/dashboard/{aba}?periodo&campanha&filial`) com
agregações MongoDB sobre `leads`, `conversations`, `messages`, `campaigns`, sempre com
`companyId` + escopo; tendência contra o período anterior de mesmo tamanho (variação < 2% =
estável; sem base = "sem base anterior"). Última aba em `localStorage` (`crm-dashboard-tab`); filtros
na URL (`useUrlFilters`). Visões da Diretoria projetam só agregados (sem nome/documento, FR-068).
Metas e crédito/histórico: blocos "Em desenvolvimento".

**Rationale**: FR-061–FR-071; volume por empresa pequeno o bastante para agregação on-line.

**Alternatives considered**: coleção de métricas pré-agregadas (otimização prematura).

---

## R15. Opt-out e consentimento

**Decision**: detector puro (`src/features/conversations/utils/opt-out.ts`): normaliza (minúsculas,
sem acento, sem pontuação) e reconhece termos/frases de FR-039 como mensagem inteira ou frase
dominante; "não tenho interesse" só é opt-out fora de contexto de preço (conversa sem cotação
aberta e sem pergunta de preço nas últimas mensagens). Consentimento ("onde pegou meu número",
"quem te passou") → opt-out + resposta com a origem (campanha). Opt-out é por **cliente na
empresa** (FR-039 fala em descadastrar o cliente) e bloqueia composer, campanhas e botões.

**Rationale**: regras do protótipo; teste de regressão por frase.

**Alternatives considered**: classificação por IA (fora do escopo, FR-044).

---

## R16. Testes

**Decision**: Vitest no padrão do Smart Desk (`__tests__/**`, `environment: node`, jsdom por
arquivo, helpers `api.ts`/`db-mock.ts`/`hooks.tsx`, mock de `framer-motion` com Proxy por arquivo,
mock de `@/lib/integrations/store` no setup, sem `jest-dom`). Toda rota de empresa testa 404 para
slug inexistente e sem vínculo; toda guarda testa 403; funções puras (escopo, funil, SLA, opt-out,
agenda de campanha, contraste) têm testes unitários; testes de contrato validam as respostas MCP
com os schemas do projeto (derivados do contrato do MCP, não copiados como documentação).

**Rationale**: constituição VII e AGENTS.md seção 6.

---

## R17. Deploy e agendador

**Decision**: igual ao Smart Desk: produção na Vercel (plano Pro/Enterprise para cron por minuto,
`CRON_SECRET` nas variáveis do projeto, `maxDuration = 800`), QA em Docker (`output: standalone`,
`instrumentation.ts` inicia o agendador). Nenhuma variável nova além das do Smart Desk; as de
domínio do Smart Desk não entram, e o pacote de permissões vem por git, sem token. O Dockerfile
precisa de `git` na etapa de instalação para a dependência git. `.env.example` é criado (o Smart
Desk não tem) com os nomes, sem valores.

---

## R18. Performance e escala assumidas

**Decision**: alvo de até 30 empresas, 300 usuários, 50 mil clientes e 100 mil contatos por
empresa, 500 cards visíveis no funil, 200 conversas ativas por vendedor. Índices compostos
iniciados por `companyId` (ver data-model). Listas > 50 itens virtualizadas; paginação por cursor
em conversas e mensagens (`useInfiniteQuery`).

**Rationale**: SC-004/SC-010 com folga; revisável quando houver dados reais.
