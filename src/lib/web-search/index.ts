import { getIntegration } from "@/lib/integrations/config"
import { exaEngine } from "./exa/client"
import { searchEngineDef, type SearchEngineId } from "./registry"
import type { WebSearchEngine } from "./types"

export * from "./types"
export * from "./registry"

const ENGINES: Record<SearchEngineId, WebSearchEngine> = { exa: exaEngine }

export function getSearchEngine(id: SearchEngineId): WebSearchEngine {
    return ENGINES[id]
}

/** O motor tem a integração com a chave configurada (banco ou `.env` legado). */
export async function isSearchEngineConfigured(id: SearchEngineId): Promise<boolean> {
    const def = searchEngineDef(id)
    const resolved = await getIntegration(def.integrationId)
    return Boolean((resolved.values as { apiKey?: string }).apiKey)
}
