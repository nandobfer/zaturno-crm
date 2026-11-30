import { createIntegrationRegistry } from "@nandobfer/integracoes"
import { configureIa } from "@nandobfer/integracoes/ia"
import { AI_CONSUMPTION_ORIGIN_LABELS } from "@/features/ai/agents"
import { INTEGRATIONS, INTEGRATIONS_BASE_PATH } from "@/lib/integrations/catalog"

/**
 * Registro da central de integrações do CRM (`@nandobfer/integracoes`) — módulo PURO, usado pela tela e pelo
 * servidor: as definições de `src/lib/integrations/catalog.ts`, na ordem da lista, com a página em
 * `/administracao/integracoes/<id>` (abas no caminho, ZC-27).
 *
 * IA (ZC-75): o nome do app nos textos da biblioteca ("Uso originado pelo Zaturno CRM"), os rótulos das origens de
 * consumo (os agentes do Zaturno) e a identidade no `User-Agent` do OpenCode Go e do Command Code. Vale no servidor e
 * no navegador, porque este módulo é importado pelos dois.
 */
configureIa({
    appName: "Zaturno CRM",
    originLabels: AI_CONSUMPTION_ORIGIN_LABELS,
    // O mesmo de antes: "CRM Marketing Zaturno (opencode-go)" / "(command-code)".
    userAgent: { name: "CRM Marketing Zaturno" },
})

export const integrationsRegistry = createIntegrationRegistry({ basePath: INTEGRATIONS_BASE_PATH, integrations: INTEGRATIONS })
