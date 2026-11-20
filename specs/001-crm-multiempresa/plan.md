# Implementation Plan: CRM Multiempresa de Marketing e Campanhas

**Branch**: `001-crm-multiempresa` | **Date**: 2026-09-25 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-crm-multiempresa/spec.md`

## Summary

CRM de marketing e vendas B2B via WhatsApp em que cada empresa, identificada pelo slug da URL, tem
o próprio CRM (identidade visual, filiais, clientes, funil kanban animado, atendimento estilo
WhatsApp Web, campanhas, ofertas e dashboard por papel), tudo em um app Next.js, um domínio e um
banco MongoDB. Inclui a tela global de Integrações com rotinas agendadas, copiada sem diferença do
Smart Desk.

Abordagem técnica: **bootstrap copiando a base do Smart Desk** (configuração, shell animado,
infraestrutura, componentes genéricos, usuários/cargos, integrações e agendador), remapeando
`src/core` para `src/lib`/`src/components` e removendo o domínio do Smart Desk; permissões
extraídas para a biblioteca `@nandobfer/perfix` — repositório próprio `Zaturno-Projetos/zaturno-permissions`,
entregue nesta implementação, com **escopos generalizados e múltiplos definidos pela aplicação**
(no CRM: filial e carteira); mensageria pelo orquestrador Assistente ZATURNO via MCP
(inbound implementado pelo CRM, outbound pelo `submit_outbound_message`). Regra de desempate:
**arquitetura e padrões do Smart Desk; regras de negócio, disposição, posições e cores do
protótipo**. Capacidades inexistentes no orquestrador (disparo em lote, agendamento, templates,
entregue/lida, múltiplos números) ficam como dependências explícitas "Em desenvolvimento", nunca
simuladas. Números desconhecidos entram no atendimento como contato não identificado na empresa de
entrada. Detalhes em
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5 (strict) em Node.js 22; Next.js 16.1.4 + React 19.2.3

**Primary Dependencies**: Clerk (`@clerk/nextjs` ^6.36), Mongoose ^9.1, Zod ^4.3, TanStack Query
^5.90 e Virtual ^3.14, Tailwind 4 + Shadcn/Radix, Framer Motion ^12.34, dnd-kit (core ^6.3,
sortable ^10), Pusher ^5.3 / pusher-js ^8.4, sonner ^2, lucide-react, date-fns ^4, react-hook-form
^7.71 + `@hookform/resolvers`, Pino ^10, axios ^1.13, fuse.js ^7, xlsx ^0.18.5 + react-dropzone
^15, `@aws-sdk/client-s3` ^3.974, nodemailer ^7, `@xterm/xterm` ^6 (+ fit/search),
`@modelcontextprotocol/sdk` ^1.29, `@nandobfer/perfix` (repositório próprio com `dist/` versionado,
dependência git por tag; no pacote: TypeScript, tsup, Vitest, GitHub Actions) (research R2, R5)

**Storage**: MongoDB (um banco; coleções de negócio com `companyId`), S3 compatível para logos

**Testing**: Vitest 2.1 + React Testing Library + jsdom, padrão e helpers do Smart Desk (R16)

**Target Platform**: Vercel (produção, cron por minuto) e Docker `node:22-alpine` standalone (QA);
navegadores Chrome, Firefox, Edge, Safari, Opera; desktop a mobile

**Project Type**: aplicação web full-stack (Next.js App Router único, pnpm, sem monorepo)

**Performance Goals**: SC-003 (card assenta < 0,3 s), SC-004 (funil 500 clientes < 2 s), SC-007
(mensagem na tela < 1 s), SC-010 (dashboard < 2 s), SC-013 (tempo real ≤ 3 s em 95%), SC-014
(config em ≤ 30 s); Lighthouse ≥ 80, FCP < 1,5 s, TTI < 3,5 s, bundles ≤ 250 KB gzip

**Constraints**: isolamento por `companyId` e 404 genérica; escopo de filial; animações ≤ 300 ms com
movimento reduzido; eventos Pusher só do servidor em canais privados; sem BullMQ/Valkey/workers;
agendador interno só com variante Vercel; campanhas nunca no agendador do CRM; contrato do
orquestrador só via MCP; sem build sem pedido

**Scale/Scope**: até 30 empresas, 300 usuários, 50 mil clientes/100 mil contatos por empresa
(R18); 8 histórias, ~100 requisitos, ~25 telas (6 do CRM da empresa + administração global +
integrações)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Princípio / regra | Situação | Como o plano atende |
|---|---|---|
| I. TypeScript estrito | ✅ | `tsconfig` do Smart Desk (strict + noUnused*); tipos derivados de Zod; schemas MCP tipados |
| II. Responsabilidade e componentes ≤ 200 linhas | ✅ | `app` / `features` / `lib`; `IntegrationDetailPage` (489 linhas no Smart Desk) decomposto sem mudar comportamento (R10) |
| III. Multi-empresa por slug (NON-NEG) | ✅ | `getCompanyContext` + `notFound()`; `/api/{slug}`; `companyId` em toda coleção de negócio e índice; escopos generalizados via pacote (filial e carteira, restrição vence, lista vazia = nada);
contato não identificado pertence à empresa de entrada; slugs reservados testados; sem "tenant" (R3–R5) |
| III. Coleções sem `companyId` | ⚠️ justificado | `companies`, `users`, `roles`, `role_hierarchy`, `integration_*`, `audit_logs` (com `companyId` opcional): infraestrutura/administração global, não dados de negócio — ver Complexity Tracking |
| IV. UX, animações, tempo real (NON-NEG) | ✅ | Framer Motion em shell, kanban (dnd-kit), listas, diálogos, abas, números; resposta otimista com reversão; Pusher com canais por empresa/filial e reconexão; sonner; "Em desenvolvimento" para metas, crédito, templates e disparo (R7, R11) |
| V. Auditoria e observabilidade (NON-NEG) | ✅ | AuditLog com `companyId`; LeadEvent/ConversationEvent; Pino com `companyId`; auditoria de integrações como no Smart Desk |
| VI. Integrações por contrato oficial | ✅ | contrato só via MCP (nada copiado); dependências do orquestrador explícitas com porta indisponível (R8, contracts/orchestrator.md) |
| VII. Implementar → documentar → testar (NON-NEG) | ✅ | cada história entrega `aicontext/modules/*.md` + testes Vitest (R16) |
| Processos em background | ✅ | agendador de integrações: `instrumentation.ts` (Docker) + Vercel Cron `* * * * *` com o mesmo motor e lease; nenhuma rotina de campanha (FR-096) |
| Práticas proibidas / stack | ✅ | sem BullMQ/Valkey/workers; bibliotecas não duplicadas (removidos `react-hot-toast`, `dayjs`, `next-themes`); sem monorepo (`@nandobfer/perfix` em repositório próprio, consumido por git/tag, sem registry nem token) |
| Escopo de filial (III) generalizado | ✅ | filial continua obrigatório como escopo; a generalização acrescenta dimensões (carteira) sem ampliar acesso — sem emenda necessária |
| API pública por token → OpenAPI | ✅ | `/api/mcp` documentado em `/api/openapi.json` gerado de Zod; teste de contrato de rotas públicas |
| Quality gates (virtualização, índices, pt-BR) | ✅ | listas > 50 virtualizadas; índices iniciados por `companyId`; textos pt-BR |

**Resultado do gate**: aprovado (uma justificativa registrada). Reavaliado após a Fase 1: sem
mudanças — o desenho de dados e contratos manteve `companyId` em toda coleção de negócio, canais
Pusher por empresa/filial e nenhuma simulação de capacidade do orquestrador.

## Project Structure

### Documentation (this feature)

```text
specs/001-crm-multiempresa/
├── plan.md              # Este arquivo
├── research.md          # Fase 0 — decisões (R1–R18)
├── data-model.md        # Fase 1 — coleções, índices, transições
├── quickstart.md        # Fase 1 — validação ponta a ponta
├── contracts/
│   ├── api.md                  # APIs HTTP (globais, empresa, integrações, públicas)
│   ├── orchestrator.md         # uso do Assistente ZATURNO (sem copiar o contrato)
│   ├── realtime.md             # canais e eventos Pusher
│   └── permissions-catalog.md  # catálogo e cargos iniciais
├── checklists/requirements.md
└── tasks.md             # Fase 2 (/speckit.tasks — não criado aqui)
```

### Source Code (repository root)

```text
.env.example  components.json  docker-compose.yml  Dockerfile  eslint.config.mjs
next.config.ts  package.json  pnpm-workspace.yaml  postcss.config.mjs  tsconfig.json
vercel.json  vitest.config.ts

src/
├── instrumentation.ts              # agendador interno (Docker); nada na Vercel
├── middleware.ts                   # Clerk + rotas públicas (mcp, routines, openapi, docs)
├── app/
│   ├── layout.tsx  not-found.tsx  globals.css  page.tsx   # "/" → última empresa / seletor
│   ├── (auth)/sign-in  (auth)/sign-up
│   ├── (admin)/                    # shell global (DashboardShell)
│   │   ├── administracao/{empresas,empresas/[id],usuarios,perfis,auditoria,integracoes,integracoes/[id]}
│   │   ├── audit-logs/  profile/
│   ├── [slug]/
│   │   ├── layout.tsx              # getCompanyContext → notFound(); tema da empresa; shell
│   │   ├── page.tsx                # dashboard
│   │   ├── funil/  funil/[clienteId]/
│   │   ├── atendimento/
│   │   ├── campanhas/  campanhas/nova/  campanhas/[id]/
│   │   ├── ofertas/
│   │   └── clientes/               # lista + importação (não existe no protótipo; padrão cadastros)
│   └── api/
│       ├── users/  roles/  companies/  audit-logs/  pusher/auth/
│       ├── integrations/**  routines/scheduler-tick/  mcp/  openapi.json/  docs/
│       └── [slug]/{clients,leads,quotes,offers,conversations,contacts,templates,campaigns,dashboard}/**
├── components/
│   ├── ui/                         # shadcn (ex-src/core/ui)
│   └── motion/                     # AnimatedNumber e presets de animação
├── hooks/                          # hooks genéricos (ex-src/core/hooks)
├── features/
│   ├── layout/                     # DashboardShell, Sidebar, Header, RouteGuard, CompanySwitcher
│   ├── cadastros/                  # componentes de tela administrativa, useUrlFilters
│   ├── companies/  branches/  users/  roles/  audit/
│   ├── clients/                    # clientes, contatos, memórias, ficha
│   ├── spreadsheet-import/         # workflow genérico (nova/atualização/erro)
│   ├── funnel/                     # kanban, leads, cotações, regras de interesse
│   ├── conversations/              # atendimento, business-time, opt-out, realtime
│   ├── whatsapp/                   # OrchestratorGateway, mcp server/schemas (inbound)
│   ├── campaigns/                  # assistente, régua de exclusão, plano de envio, aprovação
│   ├── offers/
│   ├── dashboard/                  # abas por papel e agregações
│   ├── integrations/               # cópia do Smart Desk (services, testers, scheduler, openapi, ui)
│   ├── routines/utils/cron-auth.ts
│   └── public-api/openapi/         # spec + docs page da API do CRM
├── lib/
│   ├── db/{connection.ts,index.ts,models/,migrations/,plugins/,utils/}
│   ├── auth/server.ts              # getAuthContext, getCompanyContext, guardas
│   ├── permissions/{catalog.ts,bootstrap-roles.ts}
│   ├── companies/{reserved-slugs.ts,theme.ts}
│   ├── integrations/  crypto/secretBox.ts  pusher/  react-query/
│   ├── email/mailer.ts  storage/s3.ts  logger.ts  api.ts  utils.ts  types/
└── types/

__tests__/                          # setup.ts, helpers/, lib/, features/, app/ (padrão Smart Desk)
aicontext/modules/                  # companies, users-access, clients, funnel, conversations,
                                    # whatsapp, campaigns, offers, dashboard, integrations, routines
zaturno-permissions/                  # clone local de Zaturno-Projetos/zaturno-permissions (gitignored)
├── src/{catalog,permission-set,scopes,role-hierarchy,grant-guard}.ts  # núcleo puro
├── src/server/                     # fábricas de guardas (sem framework)
├── src/react/                      # provider e hooks (React peer opcional)
├── dist/                           # versionado (consumido pelo CRM via git/tag)
├── __tests__/  .github/workflows/ci.yml  package.json  tsup.config.ts
```

**Structure Decision**: app Next.js único (constituição), com a organização de pastas do Smart
Desk adaptada ao AGENTS.md (`src/core` → `src/lib` + `src/components` + `src/hooks`). Páginas do
CRM da empresa sob `src/app/[slug]`; administração global e integrações sob `src/app/(admin)`,
reaproveitando o mesmo shell.

## Ordem de entrega

Cada etapa segue implementar → documentar (`aicontext/`) → testar, e é validável sozinha.

0. **Biblioteca `@nandobfer/perfix`** (R5): criar o repositório `Zaturno-Projetos/zaturno-permissions`,
   portar e generalizar o modelo do Smart Desk (escopos genéricos), testes, CI, `dist/` versionado e
   tag `v0.1.0`; documentação no README do pacote.
1. **Bootstrap** (R1, R2): cópia da base do Smart Desk, remoção de domínio, `.env.example`,
   dependência `github:Zaturno-Projetos/zaturno-permissions#v0.1.0`, catálogo/escopos/cargos iniciais do CRM, shell com menu do CRM,
   teste de slugs reservados.
2. **US1** empresas (inclusive empresa de entrada), filiais, vínculos, resolução por slug, tema,
   seletor de empresa, 404.
3. **US8** integrações e agendador (cópia) — destrava Pusher, S3 (logo) e orquestrador
   configuráveis pela tela.
4. **US7** cargos e escopos (telas do Smart Desk + seleção de escopos no cargo).
5. Clientes, contatos, memórias e importação (base de US2–US4).
6. **US6** ofertas (importação e consulta).
7. **US2** funil kanban + cotações + ficha.
8. **US3** atendimento + MCP inbound/outbound + opt-out + contato não identificado e vínculo.
9. **US4** campanhas (até Agendada; disparo e múltiplos números como dependência).
10. **US5** dashboard.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Coleções globais sem `companyId` (`companies`, `users`, `roles`, `role_hierarchy`, `integration_configs`, `integration_statuses`, `integration_logs`, `integration_cron_jobs`) e `audit_logs` com `companyId` opcional | Cargos e integrações são globais por decisão do usuário (spec: Clarifications); usuários acessam várias empresas; a própria coleção de empresas não pode pertencer a uma empresa; auditoria cobre eventos globais | Duplicar cargos/integrações por empresa contraria as decisões registradas e a cópia fiel do Smart Desk; `companyId` obrigatório em eventos globais exigiria valor artificial |
