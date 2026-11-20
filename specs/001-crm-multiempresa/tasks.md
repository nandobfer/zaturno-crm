---

description: "Task list for CRM Multiempresa de Marketing e Campanhas"
---

# Tasks: CRM Multiempresa de Marketing e Campanhas

**Input**: Design documents from `/specs/001-crm-multiempresa/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: obrigatórios — constituição VII e AGENTS.md seção 4 exigem Vitest em toda entrega
(caminho feliz + borda; rotas de empresa cobrem 404 de slug inexistente/sem vínculo e 403).

**Documentação**: toda história termina atualizando `aicontext/modules/*.md` (constituição VII).

**Regras de cópia**: arquivos do Smart Desk (`references/smart-desk`) são **lidos e copiados**,
nunca importados nem alterados; ao copiar, remapeie `src/core/*` → `src/lib/*` /
`src/components/*` / `src/hooks/*`, troque "Smart Desk" por "CRM" e ajuste imports para `@/`.
O protótipo (`references/prototipo`) é só referência visual e de regras: nunca copie código dele.
Não rode `pnpm build` (AGENTS.md); valide com `pnpm tsc --noEmit`, `pnpm lint` e `pnpm vitest run`.

**Toda tarefa de UI** entrega tela responsiva (desktop → mobile), operável por teclado e com
animações respeitando movimento reduzido (FR-079), além de loading/vazio/erro.

**Dependências do orquestrador** (spec, Session 2026-09-26): criação de leads (só por disparo),
disparo/pausa/aborto, listagem e submissão de templates, contas de WhatsApp por empresa,
entregue/lida, "digitando" e métricas de disparo — telas construídas, capacidade exibida como
`InDevelopment`, nunca simulada.

**Ordem das fases**: segue a ordem de entrega do plan.md (não a ordem pura de prioridade), porque
US8 configura Pusher/S3/orquestrador usados pelas demais, US7 entrega os escopos e US6 fornece as
ofertas exigidas pelas cotações de US2.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: pode rodar em paralelo (arquivos diferentes, sem dependência pendente)
- **[Story]**: história da spec (US1–US8)

---

## Phase 1: Setup

### 1a. Biblioteca `@nandobfer/perfix` (repositório `Zaturno-Projetos/zaturno-permissions`)

- [X] T001 Criar o repositório `Zaturno-Projetos/zaturno-permissions` no GitHub (`gh repo create Zaturno-Projetos/zaturno-permissions --private`) e cloná-lo em `zaturno-permissions/` na raiz do CRM (já no `.gitignore`), preservando o `zaturno-permissions/README.md` existente
- [X] T002 Inicializar o pacote em `zaturno-permissions/package.json` (`name: "@nandobfer/perfix"`, `version: "0.1.0"`, `type: "module"`, `exports` para `.`, `./server`, `./react` apontando para `dist/*.js` e `dist/*.d.ts`, `peerDependencies` opcional `react >=19`, sem `publishConfig`), `tsconfig.json` strict, `tsup.config.ts` (entradas `src/index.ts`, `src/server/index.ts`, `src/react/index.tsx`, formato ESM + dts), `vitest.config.ts`, `eslint.config.mjs`, `.gitignore` que **não** ignora `dist/`
- [X] T003 [P] Portar tipos e derivação do catálogo de `references/smart-desk/src/lib/constants/permissions.ts` para `zaturno-permissions/src/catalog.ts`: `PermissionLeafDef`, `PermissionBranchDef` (com `viewKey`, `sensitive?` e novo `scopes?: string[]` herdado pelos filhos), `defineCatalog(tree)` retornando `keys`, metadados, `resolveGrants`, `requiredViewFor`, `normalizePermissionDependencies`, `sanitizePermissions` (remove chaves desconhecidas)
- [X] T004 [P] Portar `references/smart-desk/src/lib/auth/permission-set.ts` para `zaturno-permissions/src/permission-set.ts` (união de cargos ativos, coringa `*`, `hasPermission`/`hasAnyPermission`/`hasAllPermissions`, interseção para "ver como"), sem dependência de Mongoose
- [X] T005 [P] Portar `references/smart-desk/src/lib/auth/role-hierarchy.ts`, `role-order.ts` e `grant-guard.ts` para `zaturno-permissions/src/role-hierarchy.ts` e `zaturno-permissions/src/grant-guard.ts` (hierarquia fail-closed para referências não resolvidas; concessão de chave `sensitive` só por quem a possui)
- [X] T006 Implementar escopos genéricos em `zaturno-permissions/src/scopes.ts`: `defineScopes({ [nome]: { label, combine: "restrictive" | "permissive" } })`, tipo `ScopeResolver<Ctx> = (user, ctx) => Promise<Array<string | null>>`, `resolveScope({ roles, catalog, scopes, resolvers, user, ctx, viewKey })` retornando por escopo aplicável `{ kind: "global" } | { kind: "values", values } | { kind: "none" }`, `isEmptyScope` (verdadeiro se algum escopo restrito tem lista vazia); escopo não declarado pelo grupo é ignorado; com vários cargos em `restrictive`, restrição vence (substitui `references/smart-desk/src/lib/auth/branch-scope.ts`)
- [X] T007 [P] Implementar fábricas de guarda agnósticas de framework em `zaturno-permissions/src/server/index.ts`: `createGuards({ getAuth })` retornando `requirePermission(key)`, `requireAnyPermission(keys)` e `requireScope(viewKey, ctx)` que lançam/retornam erros tipados `Unauthorized` (401) e `Forbidden` (403)
- [X] T008 [P] Implementar `zaturno-permissions/src/react/index.tsx`: `PermissionsProvider` (recebe permissões efetivas e escopos), `usePermissions()` (`can`, `canAny`, `canAll`, `isAdmin`), componente `Can`; React como peer opcional
- [X] T009 Exportar a API pública em `zaturno-permissions/src/index.ts` (catalog, permission-set, scopes, role-hierarchy, grant-guard e tipos)
- [X] T010 [P] Escrever testes Vitest em `zaturno-permissions/__tests__/` cobrindo: derivação do catálogo e dependência da `viewKey`; união de cargos, `*` e cargos inativos ignorados; hierarquia fail-closed; concessão `sensitive`; escopos — restrição vence entre cargos, lista vazia = nenhum dado, escopo não declarado ignorado, dois escopos combinados (filial + carteira), `permissive`
- [X] T011 [P] Criar CI em `zaturno-permissions/.github/workflows/ci.yml` (pnpm install, lint, `tsc --noEmit`, vitest, `pnpm build` e falha se `git diff --exit-code dist/` detectar `dist/` desatualizado)
- [X] T012 Documentar uso, escopos e processo de versão (build → commit do `dist/` → tag `vX.Y.Z`) em `zaturno-permissions/README.md`; rodar `pnpm build`, versionar `dist/`, commitar, criar e enviar a tag `v0.1.0` (`git tag v0.1.0 && git push --tags`) no repositório do pacote

### 1b. Bootstrap do CRM (cópia da base do Smart Desk — research R1/R2)

- [X] T013 Criar `package.json` a partir de `references/smart-desk/package.json`: `name: "crm-marketing-campanhas"`, `version: "0.1.0"`, `packageManager: pnpm@11.4.0`, mesmos scripts (dev, lint, test, typecheck; sem scripts de domínio), dependências de research R2 incluindo `"@nandobfer/perfix": "github:Zaturno-Projetos/zaturno-permissions#v0.1.0"`, e **sem** `@google/genai`, `@tiptap/*`, `@trigger.dev/sdk`, `next-cloudinary`, `jspdf*`, `emoji-picker-react`, `react-media-recorder`, `react-markdown`, `react-hot-toast`, `dayjs`, `next-themes`, jest, `terminal-kit`, `ts-node`
- [X] T014 [P] Copiar e adaptar configurações da raiz: `tsconfig.json` (alias `@/*`), `next.config.ts` (`output: "standalone"`, `APP_VERSION`), `eslint.config.mjs`, `postcss.config.mjs`, `vitest.config.ts`, `pnpm-workspace.yaml` (só `allowBuilds`, sem workspaces) de `references/smart-desk/`
- [X] T015 [P] Criar `components.json` (shadcn new-york) com aliases `ui → @/components/ui`, `utils → @/lib/utils`, `hooks → @/hooks`, `components → @/components`
- [X] T016 [P] Copiar `references/smart-desk/Dockerfile` e `docker-compose.yml` (perfis `app`/`app-dev`, node:22-alpine multi-stage) adicionando `apk add --no-cache git` na etapa de instalação (dependência git do pacote de permissões)
- [X] T017 [P] Criar `vercel.json` com cron `{ "path": "/api/routines/scheduler-tick", "schedule": "* * * * *" }` e `maxDuration` da rota conforme `references/smart-desk/vercel.json`
- [X] T018 [P] Criar `.env.example` só com nomes (sem valores): `MONGODB_URI`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `ZATURNO_PERMISSIONS_DEPLOY_KEY_B64`, `INTEGRATIONS_ENCRYPTION_KEY`, `CRON_SECRET`, `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER`, `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER`, `S3_*`, `SMTP_*`, `ORCHESTRATOR_MCP_URL`, `ORCHESTRATOR_MCP_TOKEN`, `MCP_BEARER_TOKEN`, `MCP_SYSTEM_ID`, `APP_URL`
- [X] T019 Rodar `pnpm install` e confirmar que `node_modules/@nandobfer/perfix/dist` existe
- [X] T020 [P] Copiar `references/smart-desk/src/core/ui/*` para `src/components/ui/*` (sem `layout/sidebar|topbar` legados) e `src/core/utils/index.ts` para `src/lib/utils.ts` (`cn`)
- [X] T021 [P] Copiar `src/app/globals.css` do Smart Desk (tokens HSL, Tailwind 4) e acrescentar tokens semânticos fixos do protótipo para etapas do funil, SLA e janela 24 h (cores lidas de `references/prototipo/src` apenas como valores visuais) em `src/app/globals.css`
- [X] T022 [P] Copiar `references/smart-desk/__tests__/setup.ts` e `__tests__/helpers/{api.ts,db-mock.ts,hooks.tsx}` para `__tests__/` ajustando imports (mock de `@/lib/integrations/store` mantido; sem `jest-dom`)
- [X] T023 [P] Copiar `references/smart-desk/src/core/hooks/*` genéricos (`useClickOutside`, `useStorage`) para `src/hooks/` e `src/core/utils/storage.ts` para `src/lib/browser-storage.ts`

**Checkpoint**: `pnpm tsc --noEmit` e `pnpm vitest run` rodam (suíte vazia ou só setup).

---

## Phase 2: Foundational (bloqueia todas as histórias)

### Infraestrutura

- [X] T024 Copiar `references/smart-desk/src/core/database/db.ts` + `src/lib/db/index.ts` para `src/lib/db/connection.ts` e `src/lib/db/index.ts` (conexão cacheada serverless; `dbConnect()` executa migrações uma vez com `_migrationsDone`) e `src/lib/db/migrations/index.ts` com lista vazia
- [X] T025 [P] Copiar `references/smart-desk/src/lib/logger.ts` para `src/lib/logger.ts` com `service: "crm"` e helper `loggerFor({ companyId?, userId? })` que adiciona bindings
- [X] T026 [P] Copiar `ApiResponse`/`PaginatedResponse` de `references/smart-desk/src/core/types/common.ts` para `src/lib/types/api.ts` e acrescentar `CursorResponse<T> = { items: T[]; nextCursor: string | null }`; helpers `ok()`, `fail(status, error, code?)` em `src/lib/api/responses.ts`
- [X] T027 [P] Copiar `references/smart-desk/src/core/utils/api.ts` para `src/lib/api.ts` (axios com `baseURL: "/api"`; chamadas sem prefixo `/api`)
- [X] T028 [P] Copiar `references/smart-desk/src/lib/react-query/QueryProvider.tsx` para `src/lib/react-query/QueryProvider.tsx` (staleTime 60 s, mutations sem retry)
- [X] T029 [P] Copiar `AuditLog`, `plugins/audit.plugin.ts` e `utils/auditSnapshot.ts` do Smart Desk para `src/lib/db/models/AuditLog.ts`, `src/lib/db/plugins/audit.plugin.ts`, `src/lib/db/utils/auditSnapshot.ts`; AuditLog capped 100 MB/500 mil com `companyId` **opcional** ("ausente = evento global"), ações extras `MOVER | ATRIBUIR | APROVAR | DEVOLVER | ABORTAR | IMPORTAR | OPT_OUT | EXECUTAR`, índices `{ companyId: 1, timestamp: -1 }` e `{ companyId: 1, entidade: 1, entidadeId: 1, timestamp: -1 }`; serviço `recordAudit()` em `src/lib/audit/record.ts`
- [X] T030 [P] Copiar `references/smart-desk/src/core/storage/s3.ts` para `src/lib/storage/s3.ts` e adicionar `companyKey(companyId, ...parts)` → `companies/{companyId}/...`
- [X] T031 [P] Copiar `references/smart-desk/src/core/email/mailer.ts` para `src/lib/email/mailer.ts`
- [X] T032 [P] Copiar `references/smart-desk/src/lib/pusher/*` (server, client com `acquireChannel`/`releaseChannel`, `public-config`, `PusherConfigBridge`) para `src/lib/pusher/`; adicionar `src/lib/pusher/channels.ts` com construtores `companyAll(companyId)`, `companyBranch(companyId, branchId)`, `companyConversation(companyId, conversationId)`, `userChannel(userId)`, `integrationChannel(id)` e `publishCompanyEvent({ companyId, filialId | null, event, payload })` que publica em `-all` e, se houver filial, em `-branch-{filialId}` (contracts/realtime.md)
- [X] T033 [P] Criar `src/lib/pusher/useRealtimeConnection.ts`: observa `pusher.connection` `state_change`, expõe `{ status }`, mostra aviso discreto em `unavailable`/`failed` e, ao voltar a `connected`, chama `queryClient.invalidateQueries` para as chaves registradas; indicador "Sem tempo real" quando Pusher não configurado
- [X] T034 [P] Criar mock reutilizável de `framer-motion` (Proxy passthrough para `motion.*`, `AnimatePresence` renderizando filhos) em `__tests__/helpers/framer-motion.tsx`

### Empresas, usuários e autorização (modelos e núcleo)

- [X] T035 [P] Criar modelo `Company` em `src/lib/db/models/Company.ts` (coleção `companies`, global): `slug` único com regex `^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$`, `nome` 2–120 obrigatório, `ativa` padrão `true`, `logo { key, contentType, atualizadoEm } | null`, `cores { primaria: hex, secundaria?: hex }` (`#RRGGBB`), `parametros.custoMensagem` ≥ 0, `entrada` boolean (exatamente uma `true`), `filialEntradaId` ObjectId | null; auditPlugin
- [X] T036 [P] Criar modelo `Branch` em `src/lib/db/models/Branch.ts` (`branches`): `companyId` obrigatório, `codigo` maiúsculo único por empresa, `nome`, `cidade`, `uf` (2 letras), `regional` | null, `ativa`; índices `{ companyId: 1, codigo: 1 }` único e `{ companyId: 1, ativa: 1, uf: 1 }`
- [X] T037 [P] Copiar modelo `User` do Smart Desk para `src/lib/db/models/User.ts` removendo campos de domínio e acrescentando `empresas: [{ companyId, filiais: ObjectId[] }]` (sem empresa repetida) e `ultimaEmpresaId`; índices `{ authId: 1 }` único, `{ email: 1 }` único, `{ "empresas.companyId": 1 }`
- [X] T038 [P] Copiar modelos `Role` e `RoleHierarchy` do Smart Desk para `src/lib/db/models/Role.ts` e `RoleHierarchy.ts` substituindo `restricaoPorFilial` por `escopos: string[]` validado contra os escopos do CRM
- [X] T039 Criar `src/lib/permissions/scopes.ts` com `defineScopes({ filial: { label: "Filial", combine: "restrictive" }, carteira: { label: "Carteira", combine: "restrictive" } })` e resolvedores: `filial → User.empresas[companyId].filiais`, `carteira → [userId, null]`
- [X] T040 Criar `src/lib/permissions/catalog.ts` com `defineCatalog` contendo todos os grupos, folhas, `sensitive` e `scopes` de `contracts/permissions-catalog.md` (Dashboard, Funil, Clientes, Cotações, Atendimento, Campanhas, Ofertas, Administração, Integrações)
- [X] T041 Criar `src/lib/permissions/bootstrap-roles.ts` com `admin` (`*`, `[]`), `diretoria` (`[]`), `gerente` (`["filial"]`), `vendedor` (`["filial","carteira"]`) e as concessões de `contracts/permissions-catalog.md`; migração `src/lib/db/migrations/bootstrap-roles.ts` que cria só com a coleção `roles` vazia
- [X] T042 Criar `src/lib/permissions/scope-query.ts`: converte o resultado de `resolveScope` em filtro Mongo por recurso (`filial → filialId $in`, `carteira → responsavelId $in` ou `vendedorId $in` conforme mapeamento do recurso); escopo vazio → filtro impossível (`{ _id: { $in: [] } }`)
- [X] T043 Criar `src/lib/auth/server.ts`: `getAuthContext()` (Clerk `auth()` → User ativo + cargos ativos + permissões efetivas via `@nandobfer/perfix`), `getCompanyContext(slug)` memoizado com `React.cache` (empresa ativa + vínculo do usuário; qualquer falha → `null`), `requireCompany(slug)` que lança `CompanyNotFound`, `requirePermission`/`requireAnyPermission` via `createGuards`, `resolveCompanyScope(viewKey)`; wrapper `withCompanyRoute(handler, { permission, scope })` em `src/lib/auth/company-route.ts` aplicando 401 → 404 genérico `{ success:false, error:"Não encontrado" }` → 403 → escopo
- [X] T044 [P] Criar `src/lib/companies/reserved-slugs.ts` com todos os segmentos estáticos de primeiro nível de `src/app` e `src/app/api` (`api`, `cadastros`, `audit-logs`, `profile`, `sign-in`, `sign-up`, `docs`, `_next`, …)
- [X] T045 [P] Criar `src/lib/companies/theme.ts`: `companyThemeStyle(cores)` gera variáveis CSS (`--primary`, `--primary-foreground`, `--ring`, `--sidebar-primary`…) no formato de `globals.css`; `*-foreground` por contraste WCAG ≥ 4,5:1 (branco ou quase-preto); sem contraste possível → identidade neutra
- [X] T046 Atribuições (cargos + vínculos empresa/filial) no `publicMetadata.zaturno` do Clerk via `@nandobfer/perfix/clerk` (lidas da claim do token; fallback Backend API), perfil no Mongo, `scripts/bootstrap-admin.ts` (Clerk + Mongo, idempotente, executado com `npx tsx`, sem script no `package.json`), convite do Clerk por e-mail para novos usuários e `GET /api/users/me` retornando usuário, cargos, permissões efetivas e empresas vinculadas — sem webhook e sem "primeiro usuário vira admin"
- [X] T047 Criar `src/middleware.ts` a partir do Smart Desk (Clerk) com rotas públicas `/api/mcp`, `/api/routines/scheduler-tick`, `/api/openapi.json`, `/api/docs`, `/sign-in`, `/sign-up`

### Shell e componentes compartilhados

- [X] T048 Copiar `references/smart-desk/src/features/layout/*` (DashboardShell, Header, Sidebar, RouteGuard, `useDashboardMenu`, `route-permissions`) para `src/features/layout/`, removendo tickers, clima e "ver como"; preservar `motion.main[data-dashboard-content]`; menu do CRM (Dashboard, Funil, Atendimento, Campanhas, Ofertas, Clientes; Administração: Empresas, Usuários, Cargos, Integrações, Auditoria) montado com permissões e o slug atual; recolhimento automático no atendimento (FR-043) previsto por prop
- [X] T049 [P] Copiar `references/smart-desk/src/features/cadastros/*` (CadastroHeader, FilterCard, TableCard, Skeleton, TableAction, StatusPill, `useUrlFilters` com evento `crm:url-filters-change`, motion presets, AuditLogTab) para `src/features/cadastros/`
- [X] T050 [P] Copiar `references/smart-desk/src/features/painel/components/AnimatedNumber.tsx` para `src/components/motion/AnimatedNumber.tsx` e criar `src/components/motion/presets.ts` (durações 150–300 ms) e `src/components/motion/MotionRoot.tsx` (`MotionConfig reducedMotion="user"`)
- [X] T051 [P] Criar `src/components/feedback/{EmptyState.tsx,ErrorState.tsx,InDevelopment.tsx}` (ícone lucide + texto pt-BR + ação; `InDevelopment` com selo "Em desenvolvimento" e texto opcional de dependência, sem controles ativos)
- [X] T052 Copiar o workflow de planilhas do Smart Desk (`src/features/pricing/hooks/useSpreadsheetImportWorkflow.ts`, `SpreadsheetImportPreviewDialog`, `SpreadsheetImportExportControls`, `utils/spreadsheet.ts`) para `src/features/spreadsheet-import/` e generalizar: download do modelo, upload (react-dropzone), chamada a endpoint `validate` que devolve linhas `nova | atualizacao | erro` (+ motivo), prévia com contadores e confirmação gravando só válidas; limite 5.000 linhas
- [X] T053 Criar `src/app/layout.tsx` (ClerkProvider pt-BR, QueryProvider, `MotionRoot`, `Toaster` sonner, PusherConfigBridge) e `src/app/not-found.tsx` genérico (mesma página para qualquer 404)

### Testes da fundação

- [X] T054 [P] Teste `__tests__/lib/permissions/catalog.test.ts`: toda chave dos cargos iniciais existe no catálogo; todo escopo citado existe; grupos de Administração/Integrações sem escopo
- [X] T055 [P] Teste `__tests__/lib/permissions/scope-query.test.ts`: Vendedor (filial+carteira) gera `filialId $in` + `responsavelId $in [eu,null]`; Gerente só filial; Diretoria sem filtro; restrição sem filiais → filtro impossível; cargo restrito + cargo livre → restrição vence
- [X] T056 [P] Teste `__tests__/lib/auth/company-route.test.ts`: 401 sem sessão; 404 idêntico para slug inexistente, empresa inativa e usuário sem vínculo; 403 sem permissão; handler recebe `companyId` resolvido (nunca do corpo)
- [X] T057 [P] Teste `__tests__/lib/companies/reserved-slugs.test.ts`: varre `src/app` e `src/app/api` e falha se um segmento estático de primeiro nível não estiver em `reserved-slugs.ts`
- [X] T058 [P] Teste `__tests__/lib/companies/theme.test.ts`: foreground por contraste; cor sem contraste cai na identidade neutra
- [X] T059 [P] Teste `__tests__/features/spreadsheet-import/workflow.test.tsx`: prévia classifica linhas, confirmação envia só válidas, mais de 5.000 linhas é recusado
- [X] T060 Atualizar `aicontext/modules/permissions.md` com os caminhos reais (`src/lib/permissions/*`, `src/lib/auth/*`) e a matriz auditada inicial; criar `aicontext/modules/companies.md` com a resolução por slug, 404 genérica, slugs reservados e tema; registrar ambos no índice de `aicontext/README.md`

**Checkpoint**: fundação pronta — histórias podem começar.

---

## Phase 3: User Story 1 — Acessar o CRM da empresa com a sua identidade (P1) 🎯 MVP

**Goal**: administrador cadastra empresas (com logo/cores/empresa de entrada) e filiais, vincula
usuários a empresas/filiais; o usuário acessa `/{slug}` com a identidade da empresa, troca de
empresa sem novo login e recebe a mesma 404 para slug inexistente/sem vínculo.

**Independent Test**: quickstart itens 1–2.

### Tests for User Story 1

- [X] T061 [P] [US1] Teste `__tests__/app/api/companies.test.ts`: CRUD com `companies.view/edit`; slug reservado/duplicado recusado; troca de slug auditada; primeira empresa nasce `entrada: true`; marcar outra como entrada desmarca a anterior (exatamente uma)
- [X] T062 [P] [US1] Teste `__tests__/app/api/branches.test.ts`: `codigo` único por empresa e normalizado para maiúsculo; UF inválida recusada; 403 sem `branches.edit`
- [X] T063 [P] [US1] Teste `__tests__/app/api/users-companies.test.ts`: vínculo `empresas[{companyId, filiais}]` rejeita empresa repetida e filial de outra empresa; hierarquia de cargos respeitada
- [X] T064 [P] [US1] Teste `__tests__/app/slug-layout.test.tsx`: layout de `[slug]` chama `notFound()` para slug inexistente, empresa inativa e sem vínculo; aplica `companyThemeStyle`
- [X] T065 [P] [US1] Teste `__tests__/app/root-redirect.test.ts`: `/` redireciona para última empresa com acesso (cookie `crm-last-company`), senão única empresa, senão seletor; sem empresas → estado vazio

### Implementation for User Story 1

- [X] T066 [P] [US1] Schemas Zod de empresa e filial em `src/features/companies/schemas.ts` (mesmos usados por API e formulários; mensagens pt-BR)
- [X] T067 [US1] Serviço `src/features/companies/services/company-service.ts`: criar/editar empresa (valida slug reservado e único, garante exatamente uma `entrada` em transação, audita troca de slug e de entrada), CRUD de filiais, upload de logo (PNG/SVG/WebP ≤ 1 MB, chave `companies/{id}/logo/{uuid}.{ext}`) e URL de exibição
- [X] T068 [US1] Rotas `src/app/api/companies/route.ts`, `src/app/api/companies/[id]/route.ts`, `src/app/api/companies/[id]/logo/route.ts`, `src/app/api/companies/[id]/branches/route.ts`, `src/app/api/companies/[id]/branches/[branchId]/route.ts` (contracts/api.md, globais)
- [X] T069 [US1] Copiar as telas de usuários do Smart Desk (`src/features/users/**`, `src/app/api/users/**`) para `src/features/users/` e `src/app/api/users/`, adicionando a seção "Empresas e filiais" (seleção múltipla de empresas e, por empresa, filiais) e aviso quando um cargo restringe filial e a empresa não tem filial vinculada
- [X] T070 [P] [US1] Hooks TanStack Query `src/features/companies/hooks/{useCompanies,useCompany,useBranches}.ts` com mutações e toasts sonner
- [X] T071 [US1] Telas globais `src/app/(admin)/administracao/empresas/page.tsx` e `src/app/(admin)/administracao/empresas/[id]/page.tsx` com componentes em `src/features/companies/components/` (lista com StatusPill, formulário com prévia de cor/logo e aviso de contraste, aba Filiais, aba Auditoria, campo "Número de WhatsApp próprio" como `InDevelopment` — FR-044c; confirmação explícita ao alterar slug/entrada), cada componente ≤ ~200 linhas
- [X] T072 [US1] Layout global `src/app/(admin)/layout.tsx` com `DashboardShell` sem empresa e `RouteGuard` por permissão
- [X] T073 [US1] Layout `src/app/[slug]/layout.tsx`: `getCompanyContext(slug)` → `notFound()`; injeta `style` de `companyThemeStyle`; `DashboardShell` com logo/nome da empresa; grava `crm-last-company` e `User.ultimaEmpresaId`; provê contexto `CompanyProvider` (id, slug, nome, filiais visíveis) em `src/features/companies/context/CompanyContext.tsx`
- [X] T074 [US1] Página `src/app/page.tsx` com redirecionamento e seletor de empresas (`src/features/companies/components/CompanyPicker.tsx`, animado com Framer Motion)
- [X] T075 [P] [US1] `src/features/layout/components/CompanySwitcher.tsx` no Header: lista só empresas vinculadas, navega com `router.push('/{slug}')` preservando a seção atual quando existir
- [X] T076 [P] [US1] Página inicial provisória `src/app/[slug]/page.tsx` (substituída pelo dashboard em US5) com `EmptyState` e estado de escopo vazio ("Peça ao administrador para vincular sua filial")
- [X] T077 [US1] Documentar em `aicontext/modules/companies.md` (cadastro, empresa de entrada, logo/tema, seletor) e criar `aicontext/modules/users-access.md` (vínculos empresa/filial, 404 genérica, redirecionamento de `/`); registrar no `aicontext/README.md`

**Checkpoint**: US1 funcional e testável sozinha.

---

## Phase 4: User Story 8 — Integrações (P2, antecipada: configura Pusher, S3 e orquestrador)

**Goal**: tela global `/administracao/integracoes` idêntica ao Smart Desk, com rotinas e agendador
interno (Docker + Vercel), API pública documentada; Linx DMS e Agentes "Em desenvolvimento".

**Independent Test**: quickstart item 7 e item 11.

### Tests for User Story 8

- [X] T078 [P] [US8] Copiar os testes de integrações do Smart Desk (`references/smart-desk/__tests__/**/integrations/**`, `secretBox`, scheduler, cron-auth, openapi explorer, public-api) para `__tests__/` ajustando ids do catálogo (`crm_api`, sem `broadcast`/`sap_middleman`/`rfc_tradeslip`/`weather`/`smartdesk_api`)
- [X] T079 [P] [US8] Teste `__tests__/lib/integrations/catalog-crm.test.ts`: catálogo contém exatamente `whatsapp_orchestrator`, `pusher`, `smtp`, `storage_s3`, `crm_api`, `crons`, `linx`, `agents`; `linx`/`agents` com `status: "em_desenvolvimento"`, sem campos, tester nem ações; `DEFAULT_CRON_JOBS` só `integrations-health-check` (5 min); nenhuma rotina de campanha
- [X] T080 [P] [US8] Teste `__tests__/app/api/mcp-auth.test.ts`: `POST` e `GET /api/mcp` sem token ou com token errado → 401 (correção em relação ao Smart Desk)
- [X] T081 [P] [US8] Teste `__tests__/features/public-api/public-routes.test.ts`: toda rota pública do `middleware` está na especificação OpenAPI ou em `PUBLIC_ROUTES_OUTSIDE_SPEC`

### Implementation for User Story 8

- [X] T082 [P] [US8] Copiar `references/smart-desk/src/lib/crypto/secretBox.ts` para `src/lib/crypto/secretBox.ts` (AES-256-GCM com `INTEGRATIONS_ENCRYPTION_KEY`)
- [X] T083 [US8] Copiar `references/smart-desk/src/lib/integrations/*` (catalog, config, store, debug, log-format, runtime, schedule) para `src/lib/integrations/`, ajustando o catálogo: `whatsapp_orchestrator` (`systemId` padrão `crm`), `pusher`, `smtp`, `storage_s3`, `crm_api` (ex-`smartdesk_api`, `managedSwaggerPath`, sem token de exportação), `crons`; nova propriedade `status: "em_desenvolvimento"` para `linx` e `agents`; remover `x-sap-authorization` de `FORBIDDEN_HEADERS`
- [X] T084 [P] [US8] Copiar os quatro modelos (`integration_configs`, `integration_statuses`, `integration_logs` com TTL 48 h em `ts`, `integration_cron_jobs`) para `src/lib/db/models/` e as migrações `seed-integrations-from-env` e `repair-integration-indexes` para `src/lib/db/migrations/` (sem `move-smartdesk-token-to-public`), registrando-as em `src/lib/db/migrations/index.ts`
- [X] T085 [US8] Copiar `references/smart-desk/src/features/integrations/**` (services, schemas, testers, scheduler, openapi explorer, hooks, components, types) para `src/features/integrations/`, removendo testers/adapters de integrações excluídas; adaptador do explorador `crm_api` com base = URL interna e credencial = token de entrada do orquestrador; hooks usando `@/lib/api` sem prefixo `/api`
- [X] T086 [US8] Decompor `IntegrationDetailPage` (489 linhas no Smart Desk) em subcomponentes ≤ ~200 linhas em `src/features/integrations/components/detail/` (GeneralCard, ApiDocsCard, PublicFieldsCard, SecretFieldsCard, LogsPanel, ExplorerPane, DetailActions) sem mudança de comportamento; manter `useScrollViewportHeight`/`useMaximizedFrame` dependentes de `[data-dashboard-content]`
- [X] T087 [US8] Tratar `linx` e `agents` na lista e no detalhe com `InDevelopment` (sem status, teste, debug, edição nem explorar) em `src/features/integrations/components/`
- [X] T088 [US8] Copiar rotas `src/app/api/integrations/**` (lista, detalhe, PATCH, `test` NDJSON, `logs`, `openapi`, `explore`, `crons/jobs/[jobId]/run`) do Smart Desk, com permissões `integrations.{id}.view/.edit/.explore` e `integrations.crons.run`
- [X] T089 [US8] Copiar `src/app/api/routines/scheduler-tick/route.ts` (`maxDuration = 800`, GET/POST com Bearer `CRON_SECRET` ou segredo da integração `crons`), `src/features/routines/utils/cron-auth.ts` e `src/instrumentation.ts` (tick por minuto só em processo contínuo; sem `dispatchDueNotifications`)
- [X] T090 [US8] Copiar `src/features/whatsapp/gateway/{IWhatsAppGateway.ts,OrchestratorGateway.ts}` e `src/features/whatsapp/mcp/{mcp-schemas.ts,mcp-types.ts}` do Smart Desk (revalidar schemas contra o MCP `assistente-zaturno-docs` via `get_mcp_tool`) e criar `src/app/api/mcp/route.ts` com Bearer `incomingToken` comparado em tempo constante em **POST e GET**; handlers inbound vazios que respondem `no_reply` até US3
- [X] T091 [US8] Copiar `src/features/public-api/openapi/*` e `src/lib/public-api/paths.ts` do Smart Desk: `GET /api/openapi.json` (OpenAPI 3.1 gerado de Zod, documentando `POST /api/mcp`) e `GET /api/docs` (Swagger UI via unpkg), `PUBLIC_ROUTES_OUTSIDE_SPEC` com `scheduler-tick`
- [X] T092 [US8] Rota de autorização `src/app/api/pusher/auth/route.ts` (versão inicial): aceita `private-integration-{id}` com `integrations.{id}.view` e `private-user-{userId}` para o próprio usuário; qualquer outro nome → 403 (canais de empresa em US2/US3)
- [X] T093 [US8] Páginas `src/app/(admin)/administracao/integracoes/page.tsx` e `src/app/(admin)/administracao/integracoes/[id]/page.tsx` copiadas do Smart Desk
- [X] T094 [US8] Copiar `references/smart-desk/aicontext/modules/integrations.md` para `aicontext/modules/integrations.md` adaptado ao catálogo do CRM e criar `aicontext/modules/routines.md` (agendador Docker/Vercel, lease, proibição de rotinas de campanha); registrar no índice

**Checkpoint**: integrações configuráveis pela tela; Pusher, S3 e orquestrador disponíveis.

---

## Phase 5: User Story 7 — Administrar cargos, permissões e escopos (P3, antecipada: escopos usados por todas as telas de dados)

**Goal**: telas de cargos do Smart Desk com seleção de escopos (filial, carteira) por cargo.

**Independent Test**: criar cargo com subconjunto de permissões e restrições de filial e carteira,
atribuir a um usuário e verificar telas, ações e dados (spec US7, cenários 1–3, 2a, 2b).

### Tests for User Story 7

- [X] T095 [P] [US7] Teste `__tests__/app/api/roles.test.ts`: CRUD e reordenação com `roles.view/edit`; `escopos` só aceita `filial`/`carteira`; concessão de chave `sensitive` recusada a quem não a tem; hierarquia fail-closed; cargo inativo não concede acesso
- [X] T096 [P] [US7] Teste `__tests__/features/roles/role-form.test.tsx`: árvore de permissões marca dependência da `view`; seleção de escopos persiste; aviso ao restringir filial

### Implementation for User Story 7

- [X] T097 [US7] Copiar `references/smart-desk/src/features/roles/**` e `src/app/api/roles/**` para `src/features/roles/` e `src/app/api/roles/` usando `@nandobfer/perfix` (catálogo do CRM, `grant-guard`, hierarquia) e trocando o interruptor de restrição por filial por um seletor de escopos (checkbox por escopo definido em `src/lib/permissions/scopes.ts`, com rótulo e explicação)
- [X] T098 [US7] Página de Perfis (substitui o placeholder "Em desenvolvimento") `src/app/(admin)/administracao/perfis/page.tsx` (+ `novo` e `[id]`, como `cadastros/perfis` do Smart Desk; interface diz "perfil", API segue `/api/roles`) e `useCurrentUser`/`usePermissions` do CRM em `src/features/users/hooks/` alimentando `PermissionsProvider` em `src/app/layout.tsx`
- [X] T099 [US7] Página de auditoria global (substitui o placeholder) `src/app/(admin)/administracao/auditoria/page.tsx` + `src/app/api/audit-logs/route.ts` (`audit.view`) copiada do Smart Desk (`src/app/(dashboard)/audit-logs/**`: `AuditLogFilters`, chips, modal de detalhe, skeleton). Filtros **idênticos** aos do Smart Desk — Período (`PresetDateRangeFilter`), Usuários (`UserMultiSelectFilter`), Ação (Criar, Atualizar, Excluir, Login, Logout) e Entidade — mais **apenas** o filtro Empresa (`companyId`), todos na URL com `useUrlFilters`
- [X] T100 [US7] Atualizar `aicontext/modules/permissions.md` (tela de cargos, escopos por cargo, matriz auditada de Administração/Integrações)

**Checkpoint**: cargos e escopos editáveis; escopos aplicáveis nas próximas fases.

---

## Phase 6: Clientes e contatos — base compartilhada de US2, US3 e US4 (FR-015–FR-017a, FR-030)

> Etiquetadas `[US2]` por convenção, mas servem também a US3 e US4.

**Goal**: cadastro manual, ficha básica, memórias e importação de clientes/contatos por planilha.

**Independent Test**: quickstart item 4.

### Tests

- [X] T101 [P] [US2] Teste `__tests__/features/clients/document.test.ts`: CNPJ/CPF só dígitos com dígito verificador; telefone normalizado para E.164 com 9º dígito brasileiro; `whatsappValido`
- [X] T102 [P] [US2] Teste `__tests__/app/api/clients.test.ts`: documento único por empresa; filial da mesma empresa; exatamente um contato principal; escopo Vendedor (filial+carteira por `vendedorId`); 404 slug inexistente/sem vínculo; 403 sem `clients.edit`
- [X] T103 [P] [US2] Teste `__tests__/app/api/clients-import.test.ts`: `validate` classifica nova/atualização/erro (documento inválido, filial inexistente, documento repetido na planilha, celular inválido); `import` grava só válidas, não duplica ao reimportar, nunca desfaz opt-out e audita totais; 403 sem `clients.import` mesmo com `clients.edit`
- [X] T104 [P] [US2] Teste `__tests__/features/clients/memories.test.ts`: máximo 8 ativas; 10–160 caracteres; sem duplicata normalizada; remover arquiva e restaurar desfaz

### Implementation

- [X] T105 [P] [US2] Modelo `Client` em `src/lib/db/models/Client.ts` (`clients`): `companyId`, `documento` (CNPJ/CPF só dígitos, dígito verificador válido, único por empresa), `razaoSocial` obrigatório, `nomeFantasia | null`, `cidade`, `uf`, `filialId` (filial da mesma empresa), `vendedorId | null`, `optOut { em, motivo: "descadastro" | "consentimento" | "manual", origemMensagemId? } | null` ("nunca desfeito por importação"), `busca` normalizado; índices `{ companyId: 1, documento: 1 }` único, `{ companyId: 1, filialId: 1, vendedorId: 1 }`, índice de texto em `busca`
- [X] T106 [P] [US2] Modelo `Contact` em `src/lib/db/models/Contact.ts` (`contacts`): `companyId`, `clientId | null` (`null` = contato não identificado), `nome`, `cargo`, `filialId | null`, `origem: "cadastro" | "importacao" | "inbound_desconhecido"`, `celular` E.164 dígitos (único por cliente), `whatsappValido`, `principal`; índices `{ companyId: 1, clientId: 1, celular: 1 }` único parcial (celular existente), `{ companyId: 1, celular: 1 }` único parcial (`clientId: null`) — um único contato não identificado por celular na empresa — e `{ celular: 1, companyId: 1 }`
- [X] T107 [P] [US2] Modelo `ClientMemory` em `src/lib/db/models/ClientMemory.ts` (`client_memories`): `companyId`, `clientId`, `texto` 10–160, `ativa`, `arquivadaEm`; índice `{ companyId: 1, clientId: 1, ativa: 1 }`
- [X] T108 [P] [US2] Utilitários puros `src/features/clients/utils/{document.ts,phone.ts,search.ts}` (validação de documento, normalização E.164 igual à do orquestrador, texto de busca sem acento)
- [X] T109 [US2] Schemas Zod e serviço `src/features/clients/{schemas.ts,services/client-service.ts}`: criar/editar cliente e contatos (um principal), aplicar `scope-query` (`carteira → vendedorId`), auditoria e Pino com `companyId`
- [X] T110 [US2] Serviço de importação `src/features/clients/services/client-import-service.ts`: modelo xlsx (uma linha por contato; colunas do cliente repetidas), `validate` (classificação por linha com motivo) e `import` (revalida, `bulkWrite` só válidas, identidade por documento na empresa e celular no cliente, preserva opt-out, AuditLog `IMPORTAR` com totais; **não cria lead** — FR-019)
- [X] T111 [US2] Serviço de memórias `src/features/clients/services/memory-service.ts` (limites de FR-030; arquivar/restaurar)
- [X] T112 [US2] Rotas `src/app/api/[slug]/clients/route.ts`, `[id]/route.ts`, `[id]/contacts/route.ts`, `[id]/contacts/[contactId]/route.ts`, `[id]/memories/route.ts`, `[id]/memories/[memoryId]/route.ts`, `[id]/memories/[memoryId]/restore/route.ts`, `import/template/route.ts`, `import/validate/route.ts`, `import/route.ts` com `withCompanyRoute` e permissões de contracts/api.md
- [X] T113 [P] [US2] Hooks `src/features/clients/hooks/{useClients,useClient,useClientMutations,useClientImport,useMemories}.ts` (infinite query por cursor, resposta otimista em memórias)
- [X] T114 [US2] Tela `src/app/[slug]/clientes/page.tsx` no padrão de cadastros (filtros na URL com `useUrlFilters`, lista virtualizada acima de 50 itens com TanStack Virtual, busca, botão Importar com `src/features/spreadsheet-import`) e diálogo de cadastro rápido reutilizável `src/features/clients/components/QuickClientDialog.tsx` (react-hook-form + zodResolver com o schema da API)
- [X] T115 [US2] Criar `aicontext/modules/clients.md` (cadastro, contatos, contato não identificado, importação, memórias, escopos) e registrar no índice

---

## Phase 7: User Story 6 — Consultar ofertas vindas do Linx DMS (P3, antecipada: fonte dos itens de cotação)

**Goal**: ofertas somente leitura, carregadas por importação de planilha, com data da última carga.

**Independent Test**: quickstart item 5; spec US6 cenários 1–5.

### Tests for User Story 6

- [X] T116 [P] [US6] Teste `__tests__/app/api/offers.test.ts`: lista com filtros tipo/status/vigência e busca; escopo `filial` (ofertas `"todas"` visíveis a todos); oferta com campanha vinculada não pode ser removida; 404/403
- [X] T117 [P] [US6] Teste `__tests__/app/api/offers-import.test.ts`: reimportar por `codigoExterno` atualiza sem duplicar; linhas inválidas na prévia; `OfferImport` registra totais; 403 sem `offers.import`

### Implementation for User Story 6

- [X] T118 [P] [US6] Modelo `Offer` em `src/lib/db/models/Offer.ts` (`offers`): `companyId`, `codigoExterno` único por empresa, `nome`, `descricao`, `tipo`, `status: "rascunho" | "ativa" | "pausada" | "encerrada"`, `vigencia { inicio, fim }`, `filiais: ObjectId[] | "todas"`, `textoApresentacao`, `itens [{ _id, codigo, descricao, unidade, preco }]`; índices `{ companyId: 1, codigoExterno: 1 }` único e `{ companyId: 1, status: 1, "vigencia.fim": 1 }`
- [X] T119 [P] [US6] Modelo `OfferImport` em `src/lib/db/models/OfferImport.ts` (`offer_imports`): `companyId`, `arquivoNome`, `totais { criadas, atualizadas, recusadas }`, `userId`, `em`
- [X] T120 [US6] Serviços `src/features/offers/services/{offer-service.ts,offer-import-service.ts}` (consulta com escopo, `quotableOffers(clientId)` = ativas, vigentes e da filial do cliente; importação uma linha por item com o mesmo fluxo de T110)
- [X] T121 [US6] Rotas `src/app/api/[slug]/offers/route.ts`, `[id]/route.ts`, `quotable/route.ts`, `import/template/route.ts`, `import/validate/route.ts`, `import/route.ts`
- [X] T122 [P] [US6] Hooks `src/features/offers/hooks/{useOffers,useOffer,useOfferImport}.ts`
- [X] T123 [US6] Tela `src/app/[slug]/ofertas/page.tsx` com componentes em `src/features/offers/components/` reproduzindo o visual de `references/prototipo/src/app/(app)/ofertas` (busca, filtros na URL, cards animados, copiar texto de apresentação com toast, data da última carga, "Iniciar campanha" em oferta ativa, estado vazio explicando a origem Linx DMS)
- [X] T124 [US6] Criar `aicontext/modules/offers.md` e registrar no índice

---

## Phase 8: User Story 2 — Trabalhar o funil em um kanban animado (P1)

**Goal**: kanban de 4 colunas com arrastar e soltar animado, desfechos, atribuição, cotações com
itens de ofertas ativas, ficha do cliente e tempo real.

**Independent Test**: quickstart item 6; spec US2.

### Tests for User Story 2

- [X] T125 [P] [US2] Teste `__tests__/features/funnel/transitions.test.ts`: transições permitidas de data-model (Convertido só manual; Perdido exige motivo; arrastar para perdido/opt_out recusado; reabertura auditada)
- [X] T126 [P] [US2] Teste `__tests__/features/funnel/interest.test.ts`: 0 para opt-out/nunca respondeu; mínimo 1 se respondeu; mínimo 4 com cotação aberta; teto 3 após 7 dias e 2 após 14 dias sem movimentação
- [X] T127 [P] [US2] Teste `__tests__/features/funnel/ordering.test.ts`: novo card no topo (`min − 1024`); soltar entre A e B usa a média; rebalanceamento quando a diferença < 1e-6
- [X] T128 [P] [US2] Teste `__tests__/app/api/leads.test.ts`: nenhuma rota do CRM cria lead (cadastro, importação e vínculo de contato não criam — FR-019); `move` valida transição e grava LeadEvent + AuditLog + evento Pusher `lead-moved`; `assign`, `assign-bulk` e rodízio (prévia do total, só sem responsável, nunca troca responsável existente); escopos Vendedor/Gerente; 404/403
- [X] T129 [P] [US2] Teste `__tests__/app/api/quotes.test.ts`: só itens de ofertas ativas, vigentes e da filial do cliente; preço congelado mesmo após mudança da oferta; total calculado no servidor; primeira cotação move para `venda_quente`; sem oferta aplicável → recusa com motivo
- [X] T130 [P] [US2] Teste `__tests__/features/funnel/FunnelBoard.test.tsx` (mock framer-motion e dnd-kit): resposta otimista ao mover e reversão com toast em falha; card sem responsável com destaque; filtros na URL; sem leads, estado vazio com aviso `InDevelopment` sobre a entrada por disparo de campanha

### Implementation for User Story 2

- [X] T131 [P] [US2] Modelo `Lead` em `src/lib/db/models/Lead.ts` (`leads`): `companyId`, `clientId`, `filialId`, `etapa: "prospeccao" | "lead" | "venda_quente" | "convertido" | "perdido" | "opt_out"`, `ordem`, `responsavelId | null`, `campanhaOrigemId | null`, `interesse` 0–5, `motivoPerda` (obrigatório quando `perdido`), `ultimaMovimentacaoEm`, `respondeuEm`; índices `{ companyId: 1, etapa: 1, ordem: 1 }`, `{ companyId: 1, filialId: 1, etapa: 1 }`, `{ companyId: 1, responsavelId: 1, etapa: 1 }`, `{ companyId: 1, clientId: 1 }` único parcial (`etapa ∉ {perdido, opt_out, convertido}`)
- [X] T132 [P] [US2] Modelo `LeadEvent` em `src/lib/db/models/LeadEvent.ts` (`lead_events`): `companyId`, `leadId`, `tipo: "etapa" | "responsavel" | "interesse" | "cotacao" | "reabertura"`, `de`, `para`, `caminho: "arrastar" | "card" | "lote" | "rodizio" | "automatico" | "importacao"`, `userId | null`, `em`; índice `{ companyId: 1, leadId: 1, em: -1 }`
- [X] T133 [P] [US2] Modelo `Quote` em `src/lib/db/models/Quote.ts` (`quotes`): `companyId`, `leadId`, `clientId`, `itens [{ offerId, offerItemId, descricao, quantidade > 0, precoUnitario (congelado), subtotal }]`, `total`, `status: "aberta" | "aceita" | "cancelada"`; índice `{ companyId: 1, leadId: 1, status: 1 }`
- [X] T134 [P] [US2] Funções puras `src/features/funnel/utils/{transitions.ts,interest.ts,ordering.ts}`
- [X] T135 [US2] Serviço `src/features/funnel/services/lead-service.ts` (sem função pública de criar lead — a criação ficará no disparo de campanha, dependente do orquestrador): listar por coluna com contagens e total "Em cotação", desfechos separados, filtros de FR-024, mover (transição + ordem + LeadEvent + AuditLog + `publishCompanyEvent('lead-moved')`), atribuir, atribuir em lote, rodízio (prévia + execução), interesse, reabrir, marcar perdido; aplicando `scope-query` (`carteira → responsavelId`)
- [X] T136 [US2] Serviço `src/features/funnel/services/quote-service.ts` (itens só de `quotableOffers`, preço congelado, total no servidor, primeira cotação move para `venda_quente` com caminho `automatico`, marcar Convertido aceita a cotação)
- [X] T137 [US2] Rotas `src/app/api/[slug]/leads/route.ts`, `[id]/move/route.ts`, `[id]/assign/route.ts`, `assign-bulk/route.ts`, `round-robin/preview/route.ts`, `round-robin/route.ts`, `[id]/interest/route.ts`, `[id]/events/route.ts`, `[id]/quotes/route.ts`, `[id]/quotes/[quoteId]/route.ts`
- [X] T138 [US2] Estender `src/app/api/pusher/auth/route.ts` para `private-company-{companyId}-all` (escopo global de filial) e `private-company-{companyId}-branch-{branchId}` (filial no escopo), lendo `companyId` do nome do canal e conferindo vínculo, permissão e escopo
- [X] T139 [P] [US2] Hooks `src/features/funnel/hooks/{useFunnel,useMoveLead,useAssignLead,useRoundRobin,useQuotes,useFunnelRealtime}.ts` (resposta otimista com reversão; `useFunnelRealtime` assina canais em `useEffect` com limpeza e reposiciona cards)
- [X] T140 [US2] Componentes do kanban em `src/features/funnel/components/` (`FunnelBoard`, `FunnelColumn` virtualizada acima de 50 cards, `LeadCard` só com os campos de FR-023, `DragOverlayCard`, `OutcomesPanel` recolhível, `FunnelFilters`, `BulkAssignBar` fixa, `RoundRobinDialog`, `LostReasonDialog`, `FunnelEmptyState` com `InDevelopment` explicando que leads entram pelo disparo de campanha, botão de cadastro rápido `QuickClientDialog` de T114 — FR-017) com `@dnd-kit/core` + `sortable` + `DragOverlay` animados por Framer Motion (referência de padrão: `references/smart-desk/src/features/market/**/MarketStatusProducts.tsx`), visual e cores de etapa do protótipo (`references/prototipo/src/app/(app)/funil`), cada componente ≤ ~200 linhas
- [X] T141 [US2] Página `src/app/[slug]/funil/page.tsx` (filtros na URL, explicação da regra de cada coluna)
- [X] T142 [US2] Ficha do cliente `src/app/[slug]/funil/[clienteId]/page.tsx` com seções em `src/features/clients/components/profile/` (dados e contatos, etapa com regra, cotações com editor de itens de oferta, prévia da conversa, histórico de atribuição, memórias, crédito e histórico de compras como `InDevelopment` — FR-028a), voltar preservando filtros
- [X] T143 [US2] Criar `aicontext/modules/funnel.md` (etapas, transições, interesse, ordem, atribuição, cotações, tempo real) e registrar no índice

**Checkpoint**: funil completo e independente (clientes criados por cadastro/importação).

---

## Phase 9: User Story 3 — Conversar com o cliente em interface idêntica à do WhatsApp (P1)

**Goal**: atendimento WhatsApp Web com inbound/outbound pelo orquestrador, guardas do compositor,
assumir/devolver, opt-out/consentimento, contato não identificado e tempo real.

**Independent Test**: quickstart item 8; spec US3.

### Tests for User Story 3

- [X] T144 [P] [US3] Teste `__tests__/features/conversations/opt-out.test.ts`: termos e frases de FR-039 (sair, pare, descadastrar, cancelar, "não quero receber", "tira meu número"); "não tenho interesse" em conversa de preço não é opt-out; consentimento ("onde pegou meu número") detectado
- [X] T145 [P] [US3] Teste `__tests__/features/conversations/business-time.test.ts`: minutos comerciais seg–sex 08–18 em `America/Sao_Paulo`; `addBusinessDays`; filas de FR-046 e prioridade de "Próximas ações"
- [X] T146 [P] [US3] Teste `__tests__/features/conversations/composer-guards.test.ts`: ordem de FR-035 (assumida por outro → opt-out → janela expirada → sem conversa) e oferta de template nos dois últimos
- [X] T147 [P] [US3] Teste `__tests__/features/whatsapp/inbound.test.ts`: `resolve_user_access` permite número desconhecido quando há empresa de entrada e nega sem empresa ativa; `process_inbound_message` deduplica por id do canal, roteia pela empresa que falou por último (R9), cria contato não identificado na empresa de entrada sem responsável (duas mensagens simultâneas do mesmo número desconhecido criam um único contato), move `prospeccao → lead` na primeira resposta, aplica opt-out antes de tudo e responde `reply` só na confirmação; validação das respostas com os schemas MCP
- [X] T148 [P] [US3] Teste `__tests__/app/api/conversations.test.ts`: envio com status `enviando → enviada` / `falha` (tempo-limite 30 s); retry com novo `idempotencyKey` sem duplicar; assumir/devolver só por quem assumiu; vincular contato não identificado preserva conversa e não cria lead; escopos; 404/403
- [X] T149 [P] [US3] Teste `__tests__/features/conversations/ConversationView.test.tsx` (mock framer-motion): balões, divisores "Hoje/Ontem/dd/mm/aaaa", pílulas de evento, mensagem otimista, botões interativos ativos só na última mensagem

### Implementation for User Story 3

- [X] T150 [P] [US3] Modelo `Conversation` em `src/lib/db/models/Conversation.ts` (`conversations`): `companyId`, `contactId`, `clientId | null`, `filialId | null`, `responsavelId | null`, `assumidaEm`, `ultimaInteracaoClienteEm`, `janelaExpiraEm` (`+24 h`; `null` = nunca abriu), `ultimaMensagemEm`, `ultimaMensagemPrevia`, `vez: "cliente" | "nos" | null`, `primeiraRespostaPendenteDesde`, `naoLidas [{ userId, total }]`, `ultimoOutboundEm`; índices `{ companyId: 1, contactId: 1 }` único, `{ companyId: 1, filialId: 1, responsavelId: 1, ultimaMensagemEm: -1 }`, `{ companyId: 1, janelaExpiraEm: 1 }`
- [X] T151 [P] [US3] Modelo `Message` em `src/lib/db/models/Message.ts` (`messages`): `companyId`, `conversationId`, `direcao: "entrada" | "saida"`, `autor: "cliente" | "usuario" | "sistema"`, `userId | null`, `tipo: "text" | "template" | "interactive_buttons" | "button_reply" | "media"`, `conteudo`, `status: "recebida" | "enviando" | "enviada" | "entregue" | "lida" | "falha"`, `canalMessageId | null` (único parcial por empresa), `idempotencyKey`, `erro { code, message, retryable } | null`, `botaoRespondidoId`, `roteamento`, `campanhaId`, `enviadaEm`/`recebidaEm`; índices `{ companyId: 1, conversationId: 1, enviadaEm: -1 }` e `{ companyId: 1, canalMessageId: 1 }` único parcial
- [X] T152 [P] [US3] Modelo `ConversationEvent` em `src/lib/db/models/ConversationEvent.ts` (`conversation_events`): `companyId`, `conversationId`, `tipo: "assumida" | "devolvida" | "etapa" | "opt_out" | "botao" | "falha_envio" | "consentimento"`, `dados`, `userId | null`, `em`; índice `{ companyId: 1, conversationId: 1, em: 1 }`
- [X] T153 [P] [US3] Utilitários puros `src/features/conversations/utils/{opt-out.ts,business-time.ts,queues.ts,composer-guards.ts,window.ts}`
- [X] T154 [US3] Serviço de roteamento inbound `src/features/whatsapp/services/inbound-routing.ts` (regras 1–4 de research R9; cria contato `origem: "inbound_desconhecido"` e conversa na empresa `entrada` com `filialEntradaId` via **upsert** (`findOneAndUpdate` com `upsert` sobre `{ companyId, celular, clientId: null }`) para não duplicar com mensagens simultâneas; registra `roteamento`); teste de concorrência em T147
- [X] T155 [US3] Implementar os handlers em `src/features/whatsapp/mcp/WhatsAppMcpServer.ts` (adaptado do Smart Desk, sem IA): `resolve_user_access` e `process_inbound_message` conforme contracts/orchestrator.md (deduplicar, rotear, gravar, atualizar janela/vez/não lidas, opt-out/consentimento com `reply`, `prospeccao → lead`, eventos Pusher, `no_reply`; erro interno → `ErrorEnvelope`), ligados a `src/app/api/mcp/route.ts`
- [X] T156 [US3] Serviço outbound `src/features/conversations/services/send-service.ts` usando `OrchestratorGateway` (`submit_outbound_message`): guardas de FR-035, mensagem criada `enviando`, `sent → enviada` com `providerMessageId`, falha/tempo-limite → `falha`, retry com novo `idempotencyKey`; botões sempre `interactive_buttons`; `entregue`/`lida` nunca simulados
- [X] T157 [US3] Serviço `src/features/conversations/services/conversation-service.ts`: lista com filtros (todas, não lidas, cotações, janela expirada, filial, responsável) e escopos, timeline intercalando mensagens e eventos por cursor, assumir/devolver, marcar lida, iniciar conversa por template, opt-out manual, vincular contato não identificado (`POST .../contacts/{id}/link`: cliente existente ou novo, mescla contato duplicado, aplica filial, **não cria lead**, audita)
- [X] T158 [US3] Rotas `src/app/api/[slug]/conversations/route.ts`, `[id]/timeline/route.ts`, `[id]/messages/route.ts`, `[id]/messages/[messageId]/retry/route.ts`, `[id]/take/route.ts`, `[id]/release/route.ts`, `[id]/read/route.ts`, `src/app/api/[slug]/contacts/[contactId]/conversation/route.ts`, `src/app/api/[slug]/contacts/[contactId]/link/route.ts`, `src/app/api/[slug]/clients/[id]/opt-out/route.ts`, `src/app/api/[slug]/templates/route.ts` (responde `{ disponivel: false, motivo }` — dependência do orquestrador)
- [X] T159 [US3] Estender `src/app/api/pusher/auth/route.ts` para `private-company-{companyId}-conversation-{conversationId}` (conversa dentro de todos os escopos do usuário) e publicar `message-created`, `message-status`, `conversation-updated`, `conversation-taken`, `conversation-released` (contato sem filial só em `-all`)
- [X] T160 [P] [US3] Hooks `src/features/conversations/hooks/{useConversations,useConversationTimeline,useSendMessage,useTakeConversation,useLinkContact,useConversationListRealtime,useConversationRealtime}.ts` (mensagem otimista com `messageId` temporário, mescla sem duplicar ao reconectar)
- [X] T161 [US3] Componentes WhatsApp Web em `src/features/conversations/components/` (`ConversationList` virtualizada com busca e filtros em cascata, `ConversationListItem`, `ChatHeader` com janela 24 h, `MessageBubble` com checks de status, `DateDivider`, `EventPill`, `InteractiveButtons`, `Composer` com bloqueios explicados e seletor de template como `InDevelopment` enquanto a listagem não existir, `ClientSidePanel` com as seções da ficha, `UnidentifiedContactBanner` + `LinkContactDialog` (com cadastro de cliente novo via `QuickClientDialog` de T114 — FR-017); checks ✓✓/azul como dependência, sem simulação), visual de `references/prototipo/src/app/(app)/atendimento`, animações de entrada de mensagens e painel com Framer Motion; indicador "digitando" não exibido (dependência)
- [X] T162 [US3] Página `src/app/[slug]/atendimento/page.tsx` (menu recolhido automaticamente, escolha manual prevalece até trocar de página — FR-043; navegação de ida e volta com o funil)
- [X] T163 [US3] Criar `aicontext/modules/conversations.md` (interface, guardas, janela, SLA/filas, opt-out, contato não identificado) e `aicontext/modules/whatsapp.md` (uso do contrato via MCP, roteamento R9, empresa de entrada, dependências — sem copiar o contrato); registrar no índice

**Checkpoint**: atendimento completo com orquestrador.

---

## Phase 10: User Story 4 — Criar campanhas (P2)

**Goal**: lista e assistente de 5 etapas, aprovação por outra pessoa, ciclo até Agendada; disparo,
templates e múltiplos números como dependências do orquestrador.

**Independent Test**: quickstart item 9; spec US4.

### Tests for User Story 4

- [X] T164 [P] [US4] Teste `__tests__/features/campaigns/audience.test.ts`: régua de exclusão conta cada cliente só no primeiro motivo, na ordem fora das filiais → fora dos filtros → sem WhatsApp válido → opt-out; opt-out sempre excluído; contatos não identificados nunca entram
- [X] T165 [P] [US4] Teste `__tests__/features/campaigns/schedule-plan.test.ts`: janela padrão 08:30–17:30 recortada ao horário comercial, sem fins de semana, 2–20 msg/min (padrão 8), plano dia a dia indicando qual limite prevalece (janela ou limite diário)
- [X] T166 [P] [US4] Teste `__tests__/app/api/campaigns.test.ts`: transições (submeter, aprovar, devolver com observação ≥ 5, retirar por quem submeteu); quem submeteu não aprova; edição só em rascunho/agendada; sem oferta ativa não submete; público vazio impede submissão; `start/pause/resume/abort` → 409 `DEPENDENCIA_ORQUESTRADOR`; 404/403

### Implementation for User Story 4

- [X] T167 [P] [US4] Modelo `Campaign` em `src/lib/db/models/Campaign.ts` (`campaigns`) com todos os campos de data-model §5 (`codigo` sequencial por empresa `CMP-0001` único, `status` com os 7 estados, `segmento`, `offerId`, `template | null`, `agenda { inicio, janela { de, ate }, porMinuto 2–20 }`, `alocacao { modo: "filial" | "manual", vendedores? }`, `publicoEstimado`, `aprovacao[]`, `submetidaPor`, `disparo`, `metricas`); índices `{ companyId: 1, codigo: 1 }` único e `{ companyId: 1, status: 1, createdAt: -1 }`
- [X] T168 [P] [US4] Modelo `CampaignRecipient` em `src/lib/db/models/CampaignRecipient.ts` (`campaign_recipients`): `companyId`, `campaignId`, `clientId`, `contactId`, `responsavelId`, `status: "pendente" | "enviado" | "falha" | "excluido"`, `motivoExclusao`; índice `{ companyId: 1, campaignId: 1, status: 1 }`
- [X] T169 [P] [US4] Funções puras `src/features/campaigns/utils/{audience.ts,schedule-plan.ts,lifecycle.ts,cost.ts}` (custo = contatos × `custoMensagem`, rotulado estimativa)
- [X] T170 [US4] Porta `src/features/campaigns/dispatch/CampaignDispatchPort.ts` com adaptador `UnavailableDispatchAdapter` que recusa com `DEPENDENCIA_ORQUESTRADOR` (nenhum uso do agendador interno — FR-096)
- [X] T171 [US4] Serviço `src/features/campaigns/services/campaign-service.ts`: CRUD de rascunho/agendada (template opcional enquanto a listagem não existir — não bloqueia salvar, submeter nem aprovar), prévia de público (escopo `filial` limita filiais do segmento), prévia do plano de envio, transições com auditoria e `publishCompanyEvent('campaign-updated')`, gerar `CampaignRecipient` ao aprovar (congela público); métricas que dependem de disparo retornadas como `{ disponivel: false }` para exibição `InDevelopment` (FR-060)
- [X] T172 [US4] Rotas `src/app/api/[slug]/campaigns/route.ts`, `[id]/route.ts`, `audience-preview/route.ts`, `[id]/schedule-preview/route.ts`, `[id]/submit|approve|return|withdraw/route.ts`, `[id]/start|pause|resume|abort/route.ts`, `src/app/api/[slug]/templates/route.ts` (POST → 409 dependência)
- [X] T173 [P] [US4] Hooks `src/features/campaigns/hooks/{useCampaigns,useCampaign,useCampaignWizard,useAudiencePreview,useSchedulePreview,useCampaignActions,useCampaignsRealtime}.ts`
- [X] T174 [US4] Lista `src/app/[slug]/campanhas/page.tsx` e componentes em `src/features/campaigns/components/list/` (código, status, métricas com `AnimatedNumber` — as dependentes de disparo como `InDevelopment` —, progresso, ações por status e permissão, filtro de período na URL; ações de disparo desabilitadas com a explicação da dependência)
- [X] T175 [US4] Assistente `src/app/[slug]/campanhas/nova/page.tsx` e `src/app/[slug]/campanhas/[id]/page.tsx` com etapas em `src/features/campaigns/components/wizard/` (Segmento com filiais agrupadas por UF e público/régua em tempo real; Oferta com pausadas travadas; WhatsApp com listagem de templates como `InDevelopment`, escolha da conta/número como `InDevelopment` — FR-044c — e acesso à tela de criação de template de T175a; Agenda com plano dia a dia e alocação; Confirmar com custo estimado), troca de etapas com `AnimatePresence mode="wait"`, salvar rascunho a qualquer momento, formulários react-hook-form com o schema da API; revisão de aprovação e diálogo de devolução; visual de `references/prototipo/src/app/(app)/campanhas`
- [X] T175a [US4] Tela de criação de template em `src/features/campaigns/components/templates/TemplateEditor.tsx` (+ subcomponentes ≤ ~200 linhas): nome, categoria Marketing/Utilidade, cabeçalho, corpo com variáveis e exemplos, rodapé, botões `{id,title}` e prévia em balão de WhatsApp, validada com schema Zod em `src/features/campaigns/template-schema.ts`; botão "Enviar para aprovação da Meta" desabilitado com `InDevelopment` (FR-055); teste `__tests__/features/campaigns/TemplateEditor.test.tsx` (validação, prévia, botão de envio indisponível)
- [X] T176 [US4] Criar `aicontext/modules/campaigns.md` (ciclo de vida, aprovação, régua, plano, dependências do orquestrador) e registrar no índice

---

## Phase 11: User Story 5 — Dashboard por papel (P2)

**Goal**: dashboard como tela inicial com abas por papel, filtros, tendência e estados
independentes; metas e crédito "Em desenvolvimento".

**Independent Test**: quickstart item 10; spec US5.

### Tests for User Story 5

- [X] T177 [P] [US5] Teste `__tests__/features/dashboard/trend.test.ts`: período anterior de mesmo tamanho; variação < 2% = estável; sem base = `sem_base`
- [X] T178 [P] [US5] Teste `__tests__/app/api/dashboard.test.ts`: cada aba exige sua permissão; escopos aplicados; "Meu dia" com até 8 próximas ações sem repetir conversa; Diretoria sem nome/documento de cliente (FR-068); 404/403
- [X] T179 [P] [US5] Teste `__tests__/features/dashboard/DashboardTabs.test.tsx`: abas por permissão; última aba lembrada (`crm-dashboard-tab`); filtros preservados ao trocar de aba; estados de carregamento/vazio/erro independentes

### Implementation for User Story 5

- [X] T180 [P] [US5] Utilitários `src/features/dashboard/utils/{period.ts,trend.ts}`
- [X] T181 [US5] Serviços de agregação `src/features/dashboard/services/{my-day.ts,my-results.ts,team.ts,results.ts,base.ts,campaigns.ts}` sobre `leads`, `conversations`, `messages`, `campaigns` com `companyId` + escopos; Diretoria projeta só agregados; indicadores que dependem de disparo (disparos, custo/retorno por disparo) retornam `{ disponivel: false }` (FR-060/FR-069)
- [X] T182 [US5] Rotas `src/app/api/[slug]/dashboard/{my-day,my-results,team,results,base,campaigns}/route.ts` (resposta `{ valor, anterior, tendencia }` por indicador)
- [X] T183 [P] [US5] Hooks `src/features/dashboard/hooks/{useDashboardFilters,useDashboardTab,useMyDay,useMyResults,useTeam,useResults,useBase,useDashboardCampaigns}.ts`
- [X] T184 [US5] Componentes em `src/features/dashboard/components/` (abas por papel com `AnimatePresence`, filtros de período/campanha/filial, cartões com `AnimatedNumber` e tendência, filas do "Meu dia" com destaque crítico, tabela do Time em ordem alfabética com atribuição sem sair da tela, gráficos de Resultados/Base/Campanhas, barra e curva de meta como `InDevelopment` — FR-067a, indicadores de disparo como `InDevelopment` — FR-069), visual de `references/prototipo/src/app/(app)/dashboard`
- [X] T185 [US5] Substituir `src/app/[slug]/page.tsx` pelo dashboard
- [X] T186 [US5] Criar `aicontext/modules/dashboard.md` e registrar no índice

---

## Phase 12: Polish & Cross-Cutting

- [ ] T187 [P] Revisar todas as telas contra `references/prototipo` (posições, hierarquia, cores semânticas) e responsividade desktop→mobile
- [X] T188 [P] Revisar acessibilidade e `prefers-reduced-motion` (MotionRoot) em shell, kanban, atendimento, assistente e dashboard
- [X] T189 [P] Verificar que todo componente de `src/features/**/components` tem até ~200 linhas e decompor os que excederem — **Exceção registrada (2026-09-26)**: `IntegrationExplorer` (410), `OperationPanel` (383), `CronJobsEditor` (280) e `IntegrationDebugConsole` (237) são cópias do Smart Desk mantidas iguais para paridade de comportamento; os demais componentes estão abaixo de ~200 linhas.
- [X] T190 [P] Rodar `aft_inspect`/ESLint e remover código morto e exports não usados herdados da cópia do Smart Desk
- [X] T191 Teste de convenção de rotas `__tests__/app/api/company-routes-convention.test.ts` (mesmo estilo do teste de rotas públicas do Smart Desk, sem cenários de vazamento entre empresas): varre `src/app/api/[slug]` e falha se um handler exportado não for criado por `withCompanyRoute`; revisar manualmente que toda coleção de negócio tem `companyId` como prefixo dos índices
- [X] T192 Validar a especificação OpenAPI (`/api/openapi.json`) cobrindo `POST /api/mcp` com exemplos e respostas por status (AGENTS.md "API pública por token")
- [X] T192a Teste de carga do funil `__tests__/features/funnel/funnel-load.test.tsx`: `lead-service.list` com 500 leads (fixture) usa os índices `{ companyId, etapa, ordem }` e responde dentro do orçamento; `FunnelBoard` com 500 cards renderiza só os visíveis (virtualização) — SC-004
- [ ] T192b **Somente com autorização explícita do usuário para rodar build** (AGENTS.md): medir Lighthouse (Performance ≥ 80, FCP < 1,5 s, TTI < 3,5 s) nas telas dashboard, funil, atendimento e campanhas, tamanho dos bundles (≤ 250 KB gzip) e os tempos de SC-003, SC-004, SC-010 e SC-013; registrar resultados e pendências em `specs/001-crm-multiempresa/performance.md`
- [X] T193 Rodar `pnpm tsc --noEmit`, `pnpm lint` e `pnpm vitest run` até ficarem verdes
- [ ] T194 Executar o roteiro manual de `specs/001-crm-multiempresa/quickstart.md` (itens 1–11) e registrar pendências
- [ ] T195 Atualizar `aicontext/README.md` (índice de módulos completo) e `AGENTS.md` se algum padrão novo surgir; incrementar a versão em `package.json` no commit (AGENTS.md seção 9)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 1a (biblioteca) antes de T013/T019 (dependência git por tag `v0.1.0`).
- **Foundational (Phase 2)**: depende do Setup; bloqueia todas as histórias.
- **US1 (Phase 3)**: depende da fundação.
- **US8 (Phase 4)**: depende da fundação; pode correr em paralelo com US1 (arquivos distintos),
  mas US3 depende de T090 (MCP/gateway) e das configurações de Pusher/S3.
- **US7 (Phase 5)**: depende da fundação e de T069 (usuários).
- **Clientes (Phase 6)**: depende de US1 (empresas/filiais).
- **US6 (Phase 7)**: depende de US1; paralela à Phase 6.
- **US2 (Phase 8)**: depende das Phases 6 e 7.
- **US3 (Phase 9)**: depende da Phase 6, de US8 (T090) e de T131 (Lead) da US2.
- **US4 (Phase 10)**: depende das Phases 6, 7 e de US2 (leads em Prospecção).
- **US5 (Phase 11)**: depende de US2, US3 e US4 (dados agregados).
- **Polish**: depois das histórias desejadas.

### Within Each Story

Testes → modelos → utilitários puros → serviços → rotas → hooks → componentes/páginas →
documentação `aicontext/`.

---

## Parallel Examples

```bash
# Phase 1a — após T002:
T003 catalog.ts | T004 permission-set.ts | T005 role-hierarchy/grant-guard | T007 server | T008 react

# Phase 2 — infraestrutura:
T025 logger | T026 types | T027 axios | T028 QueryProvider | T029 AuditLog | T030 S3 | T031 mailer | T032 pusher

# US2 — modelos e puros:
T131 Lead | T132 LeadEvent | T133 Quote | T134 utils

# US3 — testes:
T144 opt-out | T145 business-time | T146 composer-guards | T147 inbound | T148 API | T149 UI
```

---

## Implementation Strategy

### MVP

1. Phase 1 (biblioteca + bootstrap) → Phase 2 (fundação) → Phase 3 (US1).
2. **Validar**: empresas, filiais, vínculos, tema, troca de empresa e 404 genérica (quickstart 1–2).

### Incremental Delivery

US8 → US7 → Clientes → US6 → US2 → US3 → US4 → US5, cada uma validada pelo seu teste
independente, documentada em `aicontext/` e com testes verdes antes da próxima.

### Notas

- Capacidades ausentes no orquestrador (disparo em lote, agendamento, templates, entregue/lida,
  múltiplos números, "digitando") ficam `InDevelopment`/409, nunca simuladas.
- Commits com bump de versão em `package.json` e sufixo `(#issue)` quando houver issue.
