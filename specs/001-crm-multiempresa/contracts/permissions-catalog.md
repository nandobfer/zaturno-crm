# Contrato: catálogo de permissões e escopos do CRM

Declarado com `@nandobfer/perfix` (repositório `Zaturno-Projetos/zaturno-permissions`):
`src/lib/permissions/catalog.ts` (`defineCatalog`, mesmo formato do `PERMISSION_TREE` do Smart Desk:
grupos com `viewKey` e `scopes`; folhas com `key`, `label`, `sensitive?`) e
`src/lib/permissions/scopes.ts` (`defineScopes`). A folha `view` de cada grupo é exigida pelas
demais (normalização automática).

## Escopos (dimensões definidas pelo CRM)

| Escopo | Valores do usuário (na empresa acessada) | Combinação entre cargos | Filtro aplicado |
|---|---|---|---|
| `filial` | filiais do vínculo `User.empresas[companyId].filiais` | `restrictive` (restrição vence) | `filialId ∈ valores` (itens sem filial ficam de fora) |
| `carteira` | `[userId, null]` (próprios + sem responsável) | `restrictive` | `responsavelId ∈ valores` (lead/conversa) ou `vendedorId ∈ valores` (cliente) |

Escopo com lista vazia ⇒ nenhum dado (nunca global). Recurso que não declara um escopo o ignora.
Novos escopos entram só no CRM (`defineScopes`), sem mudar o pacote.

## Catálogo

| Grupo | Folhas | Escopos do grupo | Observação |
|---|---|---|---|
| Dashboard | `dashboard.view`, `dashboard.team`, `dashboard.results`, `dashboard.base`, `dashboard.campaigns`, `dashboard.campaigns.costs` | `filial`, `carteira` | abas por papel (FR-061); `.costs` = custo/retorno estimado da Diretoria |
| Funil | `funnel.view`, `funnel.move`, `funnel.assign`, `funnel.assign_bulk`, `funnel.round_robin`, `funnel.mark_lost`, `funnel.reopen` | `filial`, `carteira` | |
| Clientes | `clients.view`, `clients.edit`, `clients.import`, `clients.export`, `clients.memories`, `clients.portfolio` (Minha carteira) | `filial`, `carteira` | `import` distinto de `edit` (FR-017a); vincular contato não identificado usa `clients.edit` |
| Cotações | `quotes.view`, `quotes.edit` | `filial`, `carteira` | |
| Atendimento | `conversations.view`, `conversations.reply`, `conversations.take`, `conversations.send_template`, `conversations.opt_out` | `filial`, `carteira` | assumir/devolver = `take` |
| Campanhas | `campaigns.view`, `campaigns.edit`, `campaigns.submit`, `campaigns.approve` (sensitive), `campaigns.dispatch` (sensitive), `campaigns.abort` (sensitive), `campaigns.templates.create` | `filial` (segmento limitado às filiais do escopo) | quem submeteu não aprova (regra) |
| Ofertas | `offers.view`, `offers.import` (sensitive) | `filial` | |
| Administração | `companies.view`, `companies.edit`, `branches.edit`, `users.view`, `users.edit`, `roles.view`, `roles.edit` (sensitive), `audit.view` | — (global) | telas em `/administracao` |
| Integrações | `integrations.{id}.view`, `.edit`, `.explore` para `whatsapp_orchestrator`, `pusher`, `smtp`, `storage_s3`, `crm_api`, `crons`; `integrations.crons.run` (sensitive); `integrations.linx.view`, `integrations.agents.view` | — (global) | cópia do Smart Desk; todas sensíveis; só Administrador via `*` |

## Cargos iniciais (`BOOTSTRAP_ROLES`, só com a coleção vazia)

| Cargo | `escopos` | Concessões (resumo) |
|---|---|---|
| Administrador (`admin`) | `[]` | `*` |
| Diretoria (`diretoria`) | `[]` | dashboard (Resultados, Base, Campanhas, custos), `funnel.view`, `conversations.view`, `clients.view`, `campaigns.view`, `campaigns.approve`, `campaigns.abort`, `offers.view` |
| Gerente (`gerente`) | `["filial"]` | dashboard (Time, Resultados, Campanhas), funil completo (atribuição em lote e rodízio), clientes (inclusive import), cotações, atendimento completo, campanhas (editar, submeter, aprovar, abortar), `offers.view` |
| Vendedor (`vendedor`) | `["filial", "carteira"]` | dashboard (Meu dia, Meus resultados), `funnel.view/move/mark_lost`, clientes (ver/editar/memórias), cotações, atendimento (responder, assumir, template), `campaigns.view/edit/submit`, `offers.view` |

Guardas: API `requirePermission`/`requireAnyPermission` + `resolveScope` (autoridade); UI
`usePermissions` + `RouteGuard` (experiência). Testes obrigatórios: toda rota tem guarda; todo cargo
inicial usa só chaves e escopos existentes; combinação de escopos (restrição vence, lista vazia =
nada, escopo não declarado ignorado).
