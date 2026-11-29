/**
 * Descoberta por agentes de IA (ZC-73): manifesto ARD (Agentic Resource Discovery v0.91) servido em
 * `/.well-known/ard.json` e no caminho antigo `/.well-known/ai-catalog.json`, com o mesmo conteúdo. Módulo PURO.
 * Cada entrada segue o validador oficial: `identifier` `urn:air:<publisher>:<namespace>:<nome>`, `displayName`, `type`
 * (media type `application/*`), só `url` absoluta e 2 a 5 `representativeQueries`.
 */

export const LLMS_TXT_PATH = "/llms.txt"
export const ARD_PATH = "/.well-known/ard.json"
export const LEGACY_ARD_PATH = "/.well-known/ai-catalog.json"
export const OPENAPI_PATH = "/api/openapi.json"
export const API_DOCS_PATH = "/api/docs"

export interface ArdEntry {
    identifier: string
    displayName: string
    type: string
    url: string
    description: string
    representativeQueries: string[]
    capabilities: string[]
    tags: string[]
}

/**
 * `specVersion` é obrigatório (enum `"1.0"`) no validador `ai-catalog` do Lighthouse 13.5, ainda usado pelo PSI que sonda
 * o caminho antigo; a ARD v0.91 ignora membros de topo além de `entries`.
 */
export interface ArdManifest {
    specVersion: "1.0"
    entries: ArdEntry[]
}

export function buildArdManifest({ origin }: { origin: string }): ArdManifest {
    const base = new URL(origin)
    return {
        specVersion: "1.0",
        entries: [
            {
                identifier: `urn:air:${base.hostname}:zaturno-crm:public-api`,
                displayName: "API pública do Zaturno CRM",
                type: "application/vnd.oai.openapi+json",
                url: new URL(OPENAPI_PATH, base).href,
                description:
                    "API por token do Zaturno CRM: entrada de clientes, produtos, ofertas, estoque e compras, webhook do WhatsApp e servidor MCP.",
                representativeQueries: ["enviar clientes para o CRM", "integrar estoque e ofertas ao CRM", "conectar um agente de IA ao CRM por MCP"],
                capabilities: ["DataIngestion", "MCP"],
                tags: ["crm", "whatsapp", "api"],
            },
        ],
    }
}
