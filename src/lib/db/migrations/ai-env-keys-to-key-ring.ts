import { Integration } from "@/lib/db/models/Integration"
import { encryptSecret, isSecretBoxConfigured } from "@/lib/crypto/secretBox"
import { newApiKeyId } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations } from "@/lib/integrations/store"
import { logger } from "@/lib/logger"
import type { Migration } from "./index"

/**
 * Variáveis de ambiente legadas da chave de cada provedor de IA (as do catálogo do CRM antes da ZC-75, na mesma ordem
 * de precedência). O módulo `/ia` da biblioteca não lê o `.env`: as chaves ficam só no chaveiro.
 */
export const AI_LEGACY_KEY_ENV: Readonly<Record<string, readonly string[]>> = {
    ai_gemini: ["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"],
    ai_openai: ["OPENAI_API_KEY"],
    ai_anthropic: ["ANTHROPIC_API_KEY"],
    ai_opencode_go: ["OPENCODE_GO_API_KEY"],
    ai_deepseek: ["DEEPSEEK_API_KEY"],
    ai_command_code: ["COMMAND_CODE_API_KEY", "CMD_API_KEY"],
    ai_vercel_gateway: ["AI_GATEWAY_API_KEY"],
    ai_jev: ["JEV_API_KEY", "TYPESAFE_API_KEY"],
}

/** Nome da chave criada a partir do ambiente (o mesmo que a tela mostrava para a chave do `.env`). */
export const ENV_KEY_NAME = "Chave do .env"

const AUDIT_USER = "system:migration"

function readEnv(names: readonly string[]): string | undefined {
    for (const name of names) {
        const value = process.env[name]?.trim()
        if (value) return value
    }
    return undefined
}

/**
 * Chaves de IA que ainda estavam só no `.env` (ZC-75). Antes, um provedor com o chaveiro vazio usava a chave do
 * ambiente; o módulo `/ia` não tem esse caminho. Provedor com o chaveiro VAZIO e a variável definida ganha a chave
 * "Chave do .env", cifrada, como principal e em uso — o provedor segue configurado, sem recadastro. Chaveiro com
 * alguma chave não é tocado. Sem a chave de criptografia, nada é gravado (só o aviso). O segredo nunca vai para log
 * nem auditoria. Idempotente.
 */
export async function migrateAiEnvKeysToKeyRing(): Promise<number> {
    let migrated = 0
    const canEncrypt = isSecretBoxConfigured()
    for (const [integrationId, names] of Object.entries(AI_LEGACY_KEY_ENV)) {
        const value = readEnv(names)
        if (!value) continue
        if (!canEncrypt) {
            logger.warn({ integrationId }, "[migration] chave de IA no .env sem INTEGRATIONS_ENCRYPTION_KEY: cadastre-a no chaveiro em Provedores de IA")
            continue
        }
        const doc = (await Integration.collection.findOne({ integrationId }, { projection: { apiKeys: 1 } })) as { apiKeys?: unknown[] } | null
        if (!doc || (doc.apiKeys?.length ?? 0) > 0) continue
        const id = newApiKeyId()
        const now = new Date()
        const result = await Integration.collection.updateOne(
            { integrationId, $or: [{ apiKeys: { $exists: false } }, { apiKeys: { $size: 0 } }] },
            { $set: { apiKeys: [{ id, name: ENV_KEY_NAME, secret: encryptSecret(value), createdAt: now, updatedAt: now, createdBy: AUDIT_USER }], selectedApiKeyIds: [id], activeApiKeyId: id } },
        )
        if (result.modifiedCount > 0) {
            migrated++
            logger.warn({ integrationId, keyId: id }, "[migration] chave de IA do .env levada ao chaveiro (principal e em uso)")
        }
    }
    if (migrated > 0) invalidateStoredIntegrations()
    return migrated
}

export const aiEnvKeysToKeyRingMigration: Migration = {
    name: "ai-env-keys-to-key-ring",
    run: async () => {
        await migrateAiEnvKeysToKeyRing()
    },
}
