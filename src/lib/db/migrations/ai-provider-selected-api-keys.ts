import { Integration } from "@/lib/db/models/Integration"
import { KEY_RING_INTEGRATION_IDS } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations } from "@/lib/integrations/store"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Chaveiro dos provedores de IA com várias chaves em uso (ZC-53): a chave em uso única
 * (`activeApiKeyId`) vira a lista `selectedApiKeyIds` (rodízio) e o campo antigo sai do documento.
 * Um `activeApiKeyId` que não aponta para chave existente vira lista vazia. Idempotente: só toca o
 * documento com chaveiro e ainda sem `selectedApiKeyIds`. Roda depois de `ai-provider-api-keys`.
 * O `activeApiKeyId` não está mais no schema: a gravação usa `strict: false` para conseguir apagá-lo.
 */
export async function migrateAiProviderSelectedApiKeys(): Promise<number> {
    let migrated = 0
    for (const integrationId of KEY_RING_INTEGRATION_IDS) {
        const doc = (await Integration.findOne({ integrationId }).lean()) as { apiKeys?: { id: string }[]; selectedApiKeyIds?: string[]; activeApiKeyId?: string | null } | null
        if (!doc || doc.apiKeys === undefined || doc.selectedApiKeyIds !== undefined) continue
        const active = doc.activeApiKeyId && doc.apiKeys.some((item) => item.id === doc.activeApiKeyId) ? doc.activeApiKeyId : null
        const result = await Integration.updateOne(
            { integrationId, selectedApiKeyIds: { $exists: false } },
            { $set: { selectedApiKeyIds: active ? [active] : [] }, $unset: { activeApiKeyId: "" } },
            { strict: false },
        )
        if (result.modifiedCount > 0) migrated++
    }
    if (migrated > 0) {
        invalidateStoredIntegrations()
        logger.warn({ migrated }, "[migration] chave em uso dos provedores de IA virou a lista de chaves em uso (rodízio)")
    }
    return migrated
}

export const aiProviderSelectedApiKeysMigration: Migration = {
    name: "ai-provider-selected-api-keys",
    run: async () => {
        await migrateAiProviderSelectedApiKeys()
    },
}
