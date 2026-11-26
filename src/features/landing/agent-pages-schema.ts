import { z } from "zod"
import { DEFAULT_AGENT_PAGES } from "./agent-pages-content"
import { agentMenuSchema, assistantPageSchema, attendantPageSchema, classifierPageSchema, prospectorPageSchema } from "./agent-schemas"

/**
 * Bloco `agentes` do conteúdo da landing (ZC-58). Cada página e o bloco inteiro têm `.default(...)`: uma versão
 * publicada antes da ZC-58 (sem `agentes`) continua válida e recebe as páginas de fábrica, em vez de derrubar a
 * landing inteira para o conteúdo de fábrica.
 */
export const agentPagesSchema = z
    .strictObject({
        menu: agentMenuSchema.default(DEFAULT_AGENT_PAGES.menu),
        atendente: attendantPageSchema.default(DEFAULT_AGENT_PAGES.atendente),
        classificador: classifierPageSchema.default(DEFAULT_AGENT_PAGES.classificador),
        assistente: assistantPageSchema.default(DEFAULT_AGENT_PAGES.assistente),
        garimpeiro: prospectorPageSchema.default(DEFAULT_AGENT_PAGES.garimpeiro),
    })
    .default(DEFAULT_AGENT_PAGES)
