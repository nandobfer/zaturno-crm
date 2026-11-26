import { Integration } from "@/lib/db/models/Integration"
import { isEncryptedSecret } from "@/lib/crypto/secretBox"
import { KEY_RING_INTEGRATION_IDS, newApiKeyId } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations } from "@/lib/integrations/store"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Chaveiro dos provedores de IA: a API key única (`secretValues.apiKey`) vira a primeira chave nomeada
 * ("Chave principal"), já em uso. A caixa cifrada é reaproveitada, sem decifrar.
 *
 * Só COPIA: o `secretValues.apiKey` legado fica (ignorado pelo código novo) como cópia de segurança
 * até a chave copiada ser removida ou ter o segredo substituído no chaveiro — nesse momento o
 * legado é apagado junto (`removeAiApiKey`/`updateAiApiKey`). Idempotente: só toca o documento que ainda não tem chaveiro. Só operações diretas no
 * modelo (roda dentro do `dbConnect`).
 */

export const MIGRATED_API_KEY_NAME = "Chave principal"

export async function migrateAiProviderApiKeys(): Promise<number> {
    let migrated = 0
    for (const integrationId of KEY_RING_INTEGRATION_IDS) {
        const doc = (await Integration.findOne({ integrationId }).lean()) as { secretValues?: Record<string, unknown>; apiKeys?: unknown[]; updatedAt?: Date; updatedBy?: string } | null
        const legacy = doc?.secretValues?.apiKey
        if (!doc || doc.apiKeys !== undefined || !isEncryptedSecret(legacy)) continue
        const id = newApiKeyId()
        const at = doc.updatedAt ? new Date(doc.updatedAt) : new Date()
        const result = await Integration.updateOne(
            { integrationId, apiKeys: { $exists: false } },
            { $set: { apiKeys: [{ id, name: MIGRATED_API_KEY_NAME, secret: legacy, createdAt: at, updatedAt: at, createdBy: doc.updatedBy ?? "system" }], selectedApiKeyIds: [id] } },
        )
        if (result.modifiedCount > 0) migrated++
    }
    if (migrated > 0) {
        invalidateStoredIntegrations()
        logger.warn({ migrated }, "[migration] API keys dos provedores de IA viraram a primeira chave nomeada do chaveiro")
    }
    return migrated
}

export const aiProviderApiKeysMigration: Migration = {
    name: "ai-provider-api-keys",
    run: async () => {
        await migrateAiProviderApiKeys()
    },
}
