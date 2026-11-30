import { Integration } from "@/lib/db/models/Integration"
import { KEY_RING_INTEGRATION_IDS } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations } from "@/lib/integrations/store"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

interface KeyRingDoc {
    apiKeys?: { id: string; createdAt?: Date | string }[]
    selectedApiKeyIds?: string[]
    activeApiKeyId?: string | null
}

/**
 * Chave principal de cada chaveiro dos provedores de IA (ZC-75). Antes, o chaveiro do CRM era só rodízio (as chaves em
 * uso, sem principal); o módulo `/ia` da biblioteca exige uma principal (sempre em uso) e, sem ela, o provedor fica
 * "não configurado". A principal passa a ser a primeira chave em uso na ordem de cadastro — a mesma que o rodízio já
 * usava primeiro —, e as demais em uso continuam em uso: o rodízio não muda.
 *
 * Sem chave em uso nada muda (o provedor já era "não configurado"). Documento que já tem principal válida não é tocado.
 * Idempotente; usa o driver direto (sem reescrever o autor da última alteração em todo boot).
 */
export function principalOf(doc: KeyRingDoc): string | null {
    const keys = doc.apiKeys ?? []
    if (doc.activeApiKeyId && keys.some((key) => key.id === doc.activeApiKeyId)) return null
    const selected = new Set(doc.selectedApiKeyIds ?? [])
    const inUse = keys
        .filter((key) => selected.has(key.id))
        .sort((a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime() || a.id.localeCompare(b.id))
    return inUse[0]?.id ?? null
}

export async function migrateAiKeyRingPrincipal(): Promise<number> {
    let migrated = 0
    for (const integrationId of KEY_RING_INTEGRATION_IDS) {
        const doc = (await Integration.collection.findOne({ integrationId }, { projection: { apiKeys: 1, selectedApiKeyIds: 1, activeApiKeyId: 1 } })) as KeyRingDoc | null
        if (!doc) continue
        const principal = principalOf(doc)
        if (!principal) continue
        const result = await Integration.collection.updateOne({ integrationId, activeApiKeyId: doc.activeApiKeyId ?? null }, { $set: { activeApiKeyId: principal } })
        if (result.modifiedCount > 0) migrated++
    }
    if (migrated > 0) {
        invalidateStoredIntegrations()
        logger.warn({ migrated }, "[migration] chaveiros dos provedores de IA ganharam a chave principal (a primeira em uso)")
    }
    return migrated
}

export const aiKeyRingPrincipalMigration: Migration = {
    name: "ai-key-ring-principal",
    run: async () => {
        await migrateAiKeyRingPrincipal()
    },
}
