/** Páginas públicas dos agentes (ZC-58). Módulo PURO: tela, servidor e editor da integração. */

export const LANDING_AGENT_IDS = ["atendente", "classificador", "assistente", "garimpeiro"] as const
export type LandingAgentId = (typeof LANDING_AGENT_IDS)[number]

/** Caminho público de cada página (primeiro nível; os segmentos estão em `RESERVED_SLUGS`). */
export const LANDING_AGENT_PATHS: Record<LandingAgentId, `/agente-${LandingAgentId}`> = {
    atendente: "/agente-atendente",
    classificador: "/agente-classificador",
    assistente: "/agente-assistente",
    garimpeiro: "/agente-garimpeiro",
}

export const agentPagePath = (id: LandingAgentId) => LANDING_AGENT_PATHS[id]

/** Nome de cada página no editor da integração (aba e prévia). */
export const LANDING_AGENT_LABELS: Record<LandingAgentId, string> = {
    atendente: "Agente Atendente",
    classificador: "Agente Classificador",
    assistente: "Agente Assistente",
    garimpeiro: "Agente Garimpeiro",
}

/** Âncoras das seções de uma página de agente (menu do topo). */
export const AGENT_SECTION_IDS = ["demonstracao", "como-funciona", "recursos"] as const
export type AgentSectionId = (typeof AGENT_SECTION_IDS)[number]
