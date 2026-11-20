import { dbConnect } from "@/lib/db"
import { Integration } from "@/lib/db/models/Integration"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { AcaoAuditoria, recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { runAfterResponse } from "@/lib/after-response"
import { encryptSecret, isEncryptedSecret, SecretBoxKeyError, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { getIntegrationDef } from "@/lib/integrations/catalog"
import { getIntegration } from "@/lib/integrations/config"
import { newApiKeyId } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations, type StoredApiKey } from "@/lib/integrations/store"
import { getAiProvider } from "@/lib/ai/providers"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import { AI_PROVIDER_KEYS_UPDATED_EVENT, createAiApiKeySchema, isAiApiKeyProviderId, updateAiApiKeySchema, type AiApiKeyDto, type AiApiKeyProviderId, type AiApiKeyRingDto } from "../api-keys"

/**
 * Chaveiro dos provedores de IA — SOMENTE servidor. As chaves ficam no documento da integração
 * (`integration_configs.apiKeys` + `activeApiKeyId`): uma em uso por construção. É o ÚNICO caminho de
 * gravação da API key desses provedores (o PATCH genérico de integrações a recusa).
 *
 * Quando a chave **efetiva** muda (usar outra, substituir o segredo da em uso, primeira chave, remover
 * a em uso), limpa os caches e testa o provedor de novo depois da resposta.
 */

const log = loggerFor({ module: "ai", feature: "api-keys" })
export const AI_API_KEY_AUDIT_ENTITY = "ChaveApiIA"

interface KeyRingDoc {
    apiKeys?: StoredApiKey[]
    activeApiKeyId?: string | null
    secretValues?: Record<string, unknown>
}

type Actor = { userId: string; authId?: string }

/** Provedor da rota com chaveiro; desconhecidos respondem 404. */
export function keyRingProvider(provider: string): AiApiKeyProviderId {
    if (!isAiApiKeyProviderId(provider)) throw new DomainError(404, "Provedor de IA não encontrado", "AI_PROVIDER_NOT_FOUND")
    return provider
}

const integrationOf = (provider: AiApiKeyProviderId) => getAiProvider(provider).integrationId

async function loadKeyRing(provider: AiApiKeyProviderId): Promise<KeyRingDoc | null> {
    await dbConnect()
    return (await Integration.findOne({ integrationId: integrationOf(provider) }).select({ apiKeys: 1, activeApiKeyId: 1, "secretValues.apiKey": 1 }).lean()) as KeyRingDoc | null
}

/**
 * A chave carrega o MESMO segredo que o `secretValues.apiKey` legado (cópia da migração
 * `ai-provider-api-keys`, mesma caixa cifrada)? Remover ou substituir o segredo dela tem de apagar
 * também o legado: senão o segredo "apagado" sobrevive no documento (e voltaria a valer num rollback).
 */
function holdsLegacySecret(doc: KeyRingDoc | null, item: StoredApiKey): boolean {
    const legacy = doc?.secretValues?.apiKey
    return isEncryptedSecret(legacy) && isEncryptedSecret(item.secret) && legacy.iv === item.secret.iv && legacy.ct === item.secret.ct && legacy.tag === item.secret.tag
}

const LEGACY_SECRET_PATH = "secretValues.apiKey"

function toDto(item: StoredApiKey, activeId: string | null | undefined): AiApiKeyDto {
    return { id: item.id, name: item.name, active: item.id === activeId, createdAt: new Date(item.createdAt).toISOString(), updatedAt: new Date(item.updatedAt).toISOString() }
}

/** Chaves do provedor (a em uso primeiro; as demais da mais nova para a mais antiga). Nunca devolve o segredo. */
export async function listAiApiKeys(provider: AiApiKeyProviderId): Promise<AiApiKeyRingDto> {
    const doc = await loadKeyRing(provider)
    const active = doc?.activeApiKeyId ?? null
    const keys = (doc?.apiKeys ?? []).map((item) => toDto(item, active)).sort((a, b) => Number(b.active) - Number(a.active) || b.createdAt.localeCompare(a.createdAt))
    const resolved = keys.length === 0 ? await getIntegration(integrationOf(provider)) : null
    return { keys, usingEnvKey: resolved?.secretSources.apiKey === "env" }
}

function encrypt(secret: string): EncryptedSecret {
    try {
        return encryptSecret(secret)
    } catch (error) {
        if (error instanceof SecretBoxKeyError) throw new DomainError(409, "Não é possível salvar a chave: configure INTEGRATIONS_ENCRYPTION_KEY no servidor", "SECRET_BOX_KEY_MISSING")
        throw error
    }
}

function findKey(doc: KeyRingDoc | null, keyId: string): StoredApiKey {
    const item = doc?.apiKeys?.find((candidate) => candidate.id === keyId)
    if (!item) throw new DomainError(404, "Chave de API não encontrada", "AI_API_KEY_NOT_FOUND")
    return item
}

function assertUniqueName(doc: KeyRingDoc | null, name: string, ignoreId?: string): void {
    const taken = doc?.apiKeys?.some((item) => item.id !== ignoreId && item.name.trim().toLowerCase() === name.trim().toLowerCase())
    if (taken) throw new DomainError(409, "Já existe uma chave com este nome neste provedor", "AI_API_KEY_NAME_TAKEN")
}

/** Garante o documento da integração (primeira chave sem nenhum salvamento anterior). */
async function ensureIntegrationDoc(provider: AiApiKeyProviderId, actor: Actor): Promise<void> {
    const integrationId = integrationOf(provider)
    if (await Integration.exists({ integrationId })) return
    const def = getIntegrationDef(integrationId)
    const doc = new Integration({ integrationId, environment: def.defaultEnvironment, debugMode: false, publicValues: {}, secretValues: {} })
    doc.set("_auditContext", createAuditContext(actor.authId ?? actor.userId))
    await doc.save()
}

/** Efeitos da troca da chave efetiva: caches e novo teste do provedor depois da resposta. */
async function afterEffectiveKeyChange(provider: AiApiKeyProviderId, hasActive: boolean): Promise<void> {
    const integrationId = integrationOf(provider)
    const { clearAiCatalogCache } = await import("@/lib/ai/catalog")
    clearAiCatalogCache()
    if (!hasActive) return
    runAfterResponse("ai-api-key-effects", async () => {
        const { runIntegrationTest } = await import("@/features/integrations/services/integration-test-runner")
        await runIntegrationTest(integrationId, { source: "scheduler" }).catch((error: unknown) => log.warn({ err: error, integrationId }, "[ai] Falha ao testar o provedor com a nova chave"))
    })
}

async function finish(
    provider: AiApiKeyProviderId,
    actor: Actor,
    keyId: string,
    acao: (typeof AcaoAuditoria)[keyof typeof AcaoAuditoria],
    antes: Record<string, unknown> | undefined,
    depois: Record<string, unknown> | undefined,
    effective: { changed: boolean; hasActive: boolean },
): Promise<AiApiKeyRingDto> {
    invalidateStoredIntegrations()
    await recordAudit({ userId: actor.userId, authId: actor.authId, entidade: AI_API_KEY_AUDIT_ENTITY, entidadeId: `${provider}:${keyId}`, acao, antes, depois })
    log.info({ provider, keyId, acao, effectiveChanged: effective.changed }, "[ai] Chaveiro do provedor alterado")
    if (effective.changed) await afterEffectiveKeyChange(provider, effective.hasActive)
    await publishToChannels([integrationChannel(integrationOf(provider))], AI_PROVIDER_KEYS_UPDATED_EVENT, { provider })
    return listAiApiKeys(provider)
}

/** Nova chave. A primeira do provedor (ou sem nenhuma em uso) já entra em uso. */
export async function createAiApiKey(provider: AiApiKeyProviderId, raw: unknown, actor: Actor): Promise<AiApiKeyRingDto> {
    const input = createAiApiKeySchema.parse(raw)
    const doc = await loadKeyRing(provider)
    assertUniqueName(doc, input.name)
    const secret = encrypt(input.secret)
    await ensureIntegrationDoc(provider, actor)
    const now = new Date()
    const item: StoredApiKey = { id: newApiKeyId(), name: input.name, secret, createdAt: now, updatedAt: now, createdBy: actor.userId }
    const activate = !doc?.activeApiKeyId || !doc.apiKeys?.some((candidate) => candidate.id === doc.activeApiKeyId)
    await Integration.updateOne({ integrationId: integrationOf(provider) }, { $push: { apiKeys: item }, ...(activate ? { $set: { activeApiKeyId: item.id } } : {}), _auditContext: { userId: actor.authId ?? actor.userId } })
    return finish(provider, actor, item.id, AcaoAuditoria.CRIAR, undefined, { provider, name: item.name, emUso: activate, segredo: "(definido)" }, { changed: activate, hasActive: true })
}

/** Renomear e/ou substituir o segredo (mantém o id: o consumo continua atribuído à chave). */
export async function updateAiApiKey(provider: AiApiKeyProviderId, keyId: string, raw: unknown, actor: Actor): Promise<AiApiKeyRingDto> {
    const input = updateAiApiKeySchema.parse(raw)
    const doc = await loadKeyRing(provider)
    const current = findKey(doc, keyId)
    const $set: Record<string, unknown> = { "apiKeys.$.updatedAt": new Date() }
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    if (input.name !== undefined && input.name !== current.name) {
        assertUniqueName(doc, input.name, keyId)
        $set["apiKeys.$.name"] = input.name
        antes.name = current.name
        depois.name = input.name
    }
    if (input.secret !== undefined) {
        $set["apiKeys.$.secret"] = encrypt(input.secret)
        antes.segredo = "(definido)"
        depois.segredo = "(substituído)"
    }
    if (Object.keys(depois).length === 0) return listAiApiKeys(provider)
    const clearLegacy = input.secret !== undefined && holdsLegacySecret(doc, current)
    await Integration.updateOne(
        { integrationId: integrationOf(provider), "apiKeys.id": keyId },
        { $set, ...(clearLegacy ? { $unset: { [LEGACY_SECRET_PATH]: "" } } : {}), _auditContext: { userId: actor.authId ?? actor.userId } },
    )
    const isActive = doc?.activeApiKeyId === keyId
    return finish(provider, actor, keyId, AcaoAuditoria.ATUALIZAR, { provider, ...antes }, { provider, ...depois }, { changed: isActive && input.secret !== undefined, hasActive: true })
}

/** Marca a chave como a em uso do provedor (só uma por vez). */
export async function activateAiApiKey(provider: AiApiKeyProviderId, keyId: string, actor: Actor): Promise<AiApiKeyRingDto> {
    const doc = await loadKeyRing(provider)
    const item = findKey(doc, keyId)
    if (doc?.activeApiKeyId === keyId) return listAiApiKeys(provider)
    const previous = doc?.apiKeys?.find((candidate) => candidate.id === doc.activeApiKeyId)
    await Integration.updateOne({ integrationId: integrationOf(provider), "apiKeys.id": keyId }, { $set: { activeApiKeyId: keyId }, _auditContext: { userId: actor.authId ?? actor.userId } })
    return finish(provider, actor, keyId, AcaoAuditoria.ATUALIZAR, { provider, emUso: previous?.name ?? null }, { provider, emUso: item.name }, { changed: true, hasActive: true })
}

/**
 * Remove a chave. A em uso só sai quando é a ÚNICA do provedor (o provedor volta ao `.env`, se
 * houver, ou fica "Não configurado"); com outras chaves, é preciso usar outra antes.
 */
export async function removeAiApiKey(provider: AiApiKeyProviderId, keyId: string, actor: Actor): Promise<AiApiKeyRingDto> {
    const doc = await loadKeyRing(provider)
    const item = findKey(doc, keyId)
    const isActive = doc?.activeApiKeyId === keyId
    if (isActive && (doc?.apiKeys?.length ?? 0) > 1) throw new DomainError(409, "Esta é a chave em uso: escolha outra chave antes de removê-la", "AI_API_KEY_ACTIVE")
    const clearLegacy = holdsLegacySecret(doc, item)
    await Integration.updateOne(
        { integrationId: integrationOf(provider) },
        {
            $pull: { apiKeys: { id: keyId } },
            ...(isActive ? { $set: { activeApiKeyId: null } } : {}),
            ...(clearLegacy ? { $unset: { [LEGACY_SECRET_PATH]: "" } } : {}),
            _auditContext: { userId: actor.authId ?? actor.userId },
        },
    )
    return finish(provider, actor, keyId, AcaoAuditoria.EXCLUIR, { provider, name: item.name, emUso: isActive }, undefined, { changed: isActive, hasActive: false })
}
