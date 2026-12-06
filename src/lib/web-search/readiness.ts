import { getIntegration } from "@/lib/integrations/config"
import { searchEngineDef, type SearchEngineDef, type SearchEngineId } from "./registry"

/**
 * Prontidão dos motores de busca (ZC-85), sem carregar os motores: lida pelas telas de configuração, pelo interruptor
 * e pela checagem inicial do turno.
 */

/**
 * O motor pode rodar: tem a integração com a chave configurada (banco ou `.env` legado). O Nativo não depende de
 * integração: se o modelo da vez não tiver busca nativa, a lista passa ao próximo motor na hora.
 */
export async function isSearchEngineConfigured(id: SearchEngineId): Promise<boolean> {
    const def = searchEngineDef(id)
    if (!def.integrationId) return true
    const resolved = await getIntegration(def.integrationId)
    return Boolean((resolved.values as { apiKey?: string }).apiKey)
}

export interface SearchEnginesReadiness {
    /** Algum motor da lista pode funcionar (ligar o agente só é bloqueado sem nenhum). */
    algumPronto: boolean
    /** Motores da lista que precisam de configuração, na ordem da lista. */
    faltando: Array<Pick<SearchEngineDef, "id" | "label" | "integrationId">>
    /** Cada motor da lista, na ordem das tentativas, e se está pronto. */
    motores: Array<{ id: SearchEngineId; label: string; pronto: boolean }>
}

export async function searchEnginesReadiness(ids: readonly SearchEngineId[]): Promise<SearchEnginesReadiness> {
    const unique = [...new Set(ids)]
    const motores = await Promise.all(unique.map(async (id) => ({ id, label: searchEngineDef(id).label, pronto: await isSearchEngineConfigured(id).catch(() => false) })))
    const faltando = motores
        .filter((item) => !item.pronto)
        .map((item) => {
            const def = searchEngineDef(item.id)
            return { id: def.id, label: def.label, integrationId: def.integrationId }
        })
    return { algumPronto: motores.some((item) => item.pronto), faltando, motores }
}
