/** Motores de busca na web disponíveis (puro: lido pelas telas e pelo servidor). */
export const SEARCH_ENGINES = [{ id: "exa", label: "Exa.ai", integrationId: "exa" }] as const

export const SEARCH_ENGINE_IDS = ["exa"] as const satisfies readonly (typeof SEARCH_ENGINES)[number]["id"][]

export type SearchEngineId = (typeof SEARCH_ENGINE_IDS)[number]

export const DEFAULT_SEARCH_ENGINE: SearchEngineId = "exa"

export function searchEngineDef(id: SearchEngineId) {
    return SEARCH_ENGINES.find((engine) => engine.id === id) ?? SEARCH_ENGINES[0]
}
