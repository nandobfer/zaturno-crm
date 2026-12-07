import { createEngineChain, type EngineChain } from "./chain"
import { exaEngine } from "./exa/client"
import { createNativeEngine } from "./native/engine"
import { isSearchEngineConfigured } from "./readiness"
import type { SearchEngineId } from "./registry"
import type { WebSearchContext, WebSearchEngine } from "./types"

export * from "./types"
export * from "./registry"
export * from "./readiness"
export type { EngineChain } from "./chain"

export function getSearchEngine(id: SearchEngineId, ctx: WebSearchContext): WebSearchEngine {
    return id === "nativo" ? createNativeEngine(ctx) : exaEngine
}

/** Lista de motores do turno (principal + reservas, ZC-85), com o Nativo ligado ao modelo da tentativa em andamento. */
export function createSearchEngineChain(ids: readonly SearchEngineId[], ctx: WebSearchContext): EngineChain {
    const native = createNativeEngine(ctx)
    return createEngineChain(ids, { engineOf: (id) => (id === "nativo" ? native : exaEngine), isConfigured: isSearchEngineConfigured })
}
