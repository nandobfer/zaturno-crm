/**
 * Motores de busca na web disponíveis (puro: lido pelas telas e pelo servidor). `integrationId` é a integração que
 * guarda a chave do motor; o Nativo (ZC-85, busca do próprio modelo) não depende de integração.
 */
export const SEARCH_ENGINES = [
    { id: "exa", label: "Exa.ai", integrationId: "exa" },
    { id: "nativo", label: "Nativo", integrationId: null },
] as const satisfies readonly { id: string; label: string; integrationId: string | null }[]

export const SEARCH_ENGINE_IDS = ["exa", "nativo"] as const satisfies readonly (typeof SEARCH_ENGINES)[number]["id"][]

export type SearchEngineId = (typeof SEARCH_ENGINE_IDS)[number]

export type SearchEngineDef = (typeof SEARCH_ENGINES)[number]

export const DEFAULT_SEARCH_ENGINE: SearchEngineId = "exa"

export function searchEngineDef(id: SearchEngineId): SearchEngineDef {
    return SEARCH_ENGINES.find((engine) => engine.id === id) ?? SEARCH_ENGINES[0]
}

/** Lista na ordem das tentativas: o principal e depois as reservas. */
export function searchEngineList(feature: { motorBusca: SearchEngineId; motoresReserva?: readonly SearchEngineId[] | null }): SearchEngineId[] {
    return [feature.motorBusca, ...(feature.motoresReserva ?? [])]
}
