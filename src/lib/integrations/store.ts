import { mongoosePersistence } from "@nandobfer/integracoes/mongoose"
import type { StoredIntegration } from "@nandobfer/integracoes/server"
import { dbConnect } from "@/lib/db"

/**
 * Leitura crua das configurações gravadas (`integration_configs`, o formato da central `@nandobfer/integracoes`).
 * SOMENTE servidor. É a fonte da persistência da central do CRM (`runtime.ts`), que guarda o cache de 30 s por
 * processo: aqui não há cache, só uma leitura compartilhada entre chamadas simultâneas (a central pede uma
 * integração por vez ao montar a lista). Os testes trocam este módulo para alimentar a configuração sem banco.
 */

export { INTEGRATION_CACHE_TTL_MS, invalidateStoredIntegrations, type StoredApiKey, type StoredIntegration } from "@nandobfer/integracoes/server"

/** Persistência Mongoose da biblioteca (mesmas coleções de sempre). */
export const basePersistence = mongoosePersistence()
let inflight: Promise<Map<string, StoredIntegration>> | null = null

/** Todas as configurações gravadas, por id (uma consulta para as chamadas simultâneas). */
export async function loadStoredIntegrations(): Promise<Map<string, StoredIntegration>> {
    if (!inflight) {
        inflight = (async () => {
            await dbConnect()
            const docs = await basePersistence.configs.list()
            return new Map(docs.map((doc) => [doc.integrationId, doc]))
        })().finally(() => {
            inflight = null
        })
    }
    return inflight
}

export async function loadStoredIntegration(id: string): Promise<StoredIntegration | null> {
    return (await loadStoredIntegrations()).get(id) ?? null
}
