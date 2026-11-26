import { z } from "zod"
import { DEFAULT_AGENT_PAGES } from "./agent-pages-content"
import { agentMenuSchema, assistantPageSchema, attendantPageSchema, classifierPageSchema, prospectorPageSchema } from "./agent-schemas"

/**
 * Bloco `agentes` do conteúdo da landing (ZC-58), na PUBLICAÇÃO (editor, API e MCP): tudo obrigatório. Publicar sem o
 * bloco ou sem uma página é recusado, em vez de trocar em silêncio as páginas publicadas pelas de fábrica (e o JSON
 * Schema da ferramenta não carrega o texto de fábrica como `default`).
 */
export const agentPagesSchema = z.strictObject({
    menu: agentMenuSchema,
    atendente: attendantPageSchema,
    classificador: classifierPageSchema,
    assistente: assistantPageSchema,
    garimpeiro: prospectorPageSchema,
})

/**
 * O mesmo bloco na LEITURA do que está gravado (`normalize`): uma versão publicada antes da ZC-58 (sem `agentes`, ou
 * sem uma página) continua válida e recebe as páginas de fábrica, em vez de derrubar a landing inteira para o conteúdo
 * de fábrica.
 */
export const storedAgentPagesSchema = z
    .strictObject({
        menu: agentMenuSchema.default(DEFAULT_AGENT_PAGES.menu),
        atendente: attendantPageSchema.default(DEFAULT_AGENT_PAGES.atendente),
        classificador: classifierPageSchema.default(DEFAULT_AGENT_PAGES.classificador),
        assistente: assistantPageSchema.default(DEFAULT_AGENT_PAGES.assistente),
        garimpeiro: prospectorPageSchema.default(DEFAULT_AGENT_PAGES.garimpeiro),
    })
    .default(DEFAULT_AGENT_PAGES)
