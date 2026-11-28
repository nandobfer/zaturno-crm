import { createIntegrationRegistry } from "@nandobfer/integracoes"
import { INTEGRATIONS, INTEGRATIONS_BASE_PATH } from "@/lib/integrations/catalog"

/**
 * Registro da central de integrações do CRM (`@nandobfer/integracoes`) — módulo PURO, usado pela tela e pelo
 * servidor: as definições de `src/lib/integrations/catalog.ts`, na ordem da lista, com a página em
 * `/administracao/integracoes/<id>` (abas no caminho, ZC-27).
 */
export const integrationsRegistry = createIntegrationRegistry({ basePath: INTEGRATIONS_BASE_PATH, integrations: INTEGRATIONS })
