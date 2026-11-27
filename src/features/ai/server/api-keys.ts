import { dbConnect } from "@/lib/db"
import { Integration } from "@/lib/db/models/Integration"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { AcaoAuditoria, recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import { runAfterResponse } from "@/lib/after-response"
import { encryptSecret, isEncryptedSecret, SecretBoxKeyError, type EncryptedSecret } from "@/lib/crypto/secretBox"
import { getIntegrationDef } from "@/lib/integrations/catalog"
import { getIntegration, selectedApiKeysOf } from "@/lib/integrations/config"
import { newApiKeyId } from "@/lib/integrations/key-ring"
import { invalidateStoredIntegrations, type StoredApiKey } from "@/lib/integrations/store"
import { getAiProvider } from "@/lib/ai/providers"
import { aiKeyBillingSchema, billingOf, type AiKeyBilling, type StoredAiKeyBilling } from "@/features/ai-billing/schemas"
import { loggerFor } from "@/lib/logger"
import { integrationChannel, publishToChannels } from "@/lib/pusher/channels"
import {
    AI_PROVIDER_KEYS_UPDATED_EVENT,
    aiApiKeySelectionSchema,
    createAiApiKeySchema,
    hasKeyBilling,
    isAiApiKeyProviderId,
    updateAiApiKeySchema,
    type AiApiKeyDto,
    type AiApiKeyProviderId,
    type AiApiKeyRingDto,
} from "../api-keys"

/**
 * Chaveiro dos provedores de IA (ZC-53, portado do Opex sem a chave principal) — SOMENTE servidor. As
 * chaves ficam no documento da integração: `integration_configs.apiKeys` e as **em uso** (rodízio) em
 * `selectedApiKeyIds`, lidas sempre por `selectedApiKeysOf`. Com chaves cadastradas, o provedor nunca
 * fica sem chave em uso (409 `AI_API_KEY_LAST_ACTIVE`). É o ÚNICO caminho de gravação da API key
 * desses provedores (o PATCH genérico de integrações a recusa).
 *
 * Quando o rodízio muda (pôr/tirar de uso, substituir o segredo de uma em uso, primeira chave, remover
 * uma em uso), limpa os caches e testa o provedor de novo depois da resposta.
 */

const log = loggerFor({ module: "ai", feature: "api-keys" })
export const AI_API_KEY_AUDIT_ENTITY = "ChaveApiIA"

interface KeyRingDoc {
    apiKeys?: StoredApiKey[]
    selectedApiKeyIds?: string[]
    secretValues?: Record<string, unknown>
}

const LAST_ACTIVE_MESSAGE = "Esta é a única chave em uso: ponha outra chave em uso antes de"

type Actor = { userId: string; authId?: string }

/** Provedor da rota com chaveiro; desconhecidos respondem 404. */
export function keyRingProvider(provider: string): AiApiKeyProviderId {
    if (!isAiApiKeyProviderId(provider)) throw new DomainError(404, "Provedor de IA não encontrado", "AI_PROVIDER_NOT_FOUND")
    return provider
}

const integrationOf = (provider: AiApiKeyProviderId) => getAiProvider(provider).integrationId

async function loadKeyRing(provider: AiApiKeyProviderId): Promise<KeyRingDoc | null> {
    await dbConnect()
    return (await Integration.findOne({ integrationId: integrationOf(provider) }).select({ apiKeys: 1, selectedApiKeyIds: 1, "secretValues.apiKey": 1 }).lean()) as KeyRingDoc | null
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

/** Ids em uso, normalizados (sem ids removidos). */
const selectedIdsOf = (doc: KeyRingDoc | null): string[] => selectedApiKeysOf(doc).map((item) => item.id)

function stripSetAt(billing: StoredAiKeyBilling): AiKeyBilling {
    const plan: Partial<StoredAiKeyBilling> = { ...billing }
    delete plan.setAt
    return plan as AiKeyBilling
}

function toDto(item: StoredApiKey, selected: ReadonlySet<string>): AiApiKeyDto {
    return {
        id: item.id,
        name: item.name,
        active: selected.has(item.id),
        createdAt: new Date(item.createdAt).toISOString(),
        updatedAt: new Date(item.updatedAt).toISOString(),
        billing: stripSetAt(billingOf(item.billing)),
        billingNotices: [],
    }
}

/** Chaves do provedor (as em uso primeiro; depois da mais nova para a mais antiga). Nunca devolve o segredo. */
export async function listAiApiKeys(provider: AiApiKeyProviderId): Promise<AiApiKeyRingDto> {
    const doc = await loadKeyRing(provider)
    const selected = new Set(selectedIdsOf(doc))
    const keys = (doc?.apiKeys ?? []).map((item) => toDto(item, selected)).sort((a, b) => Number(b.active) - Number(a.active) || b.createdAt.localeCompare(a.createdAt))
    // Avisos do plano (ZC-63): falha na leitura não derruba a lista de chaves.
    if (hasKeyBilling(provider) && keys.some((key) => key.billing.mode !== "usage")) {
        const { keyBillingNotices } = await import("@/features/ai-billing/server/key-notices")
        const notices = await keyBillingNotices(provider, doc?.apiKeys ?? []).catch((error: unknown) => {
            log.warn({ provider, err: error instanceof Error ? error.message : String(error) }, "[ai] avisos dos planos de cobrança indisponíveis")
            return new Map<string, string[]>()
        })
        for (const key of keys) key.billingNotices = notices.get(key.id) ?? []
    }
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

/** Efeitos da troca do rodízio: caches e novo teste do provedor depois da resposta. */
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

/** Nova chave. A primeira do provedor (ou sem nenhuma em uso) já entra em uso; as demais, fora de uso. */
export async function createAiApiKey(provider: AiApiKeyProviderId, raw: unknown, actor: Actor): Promise<AiApiKeyRingDto> {
    const input = createAiApiKeySchema.parse(raw)
    const doc = await loadKeyRing(provider)
    assertUniqueName(doc, input.name)
    const secret = encrypt(input.secret)
    await ensureIntegrationDoc(provider, actor)
    const now = new Date()
    const item: StoredApiKey = { id: newApiKeyId(), name: input.name, secret, createdAt: now, updatedAt: now, createdBy: actor.userId }
    const activate = selectedIdsOf(doc).length === 0
    await Integration.updateOne(
        { integrationId: integrationOf(provider) },
        { $push: { apiKeys: item }, ...(activate ? { $set: { selectedApiKeyIds: [item.id] } } : {}), _auditContext: { userId: actor.authId ?? actor.userId } },
    )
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
    const isActive = selectedIdsOf(doc).includes(keyId)
    return finish(provider, actor, keyId, AcaoAuditoria.ATUALIZAR, { provider, ...antes }, { provider, ...depois }, { changed: isActive && input.secret !== undefined, hasActive: true })
}

/**
 * Gravação atômica sobre a chave: `matchedCount` 0 = a chave sumiu entre a leitura e a gravação (404)
 * ou a condição lida mudou (409), sem auditoria nem evento de um sucesso que não houve.
 */
async function updateKey(provider: AiApiKeyProviderId, keyId: string, filter: Record<string, unknown>, update: Record<string, unknown>): Promise<void> {
    const result = await Integration.updateOne({ integrationId: integrationOf(provider), "apiKeys.id": keyId, ...filter }, update)
    if (result.matchedCount > 0) return
    findKey(await loadKeyRing(provider), keyId)
    throw new DomainError(409, "O chaveiro mudou ao mesmo tempo: confira a lista e tente de novo", "AI_API_KEY_CONFLICT")
}

/**
 * Põe ou tira a chave do rodízio. A última em uso não sai (409 `AI_API_KEY_LAST_ACTIVE`): o provedor com
 * chaves cadastradas nunca fica sem chave em uso. A gravação é atômica (`$addToSet`/`$pull`): cliques
 * seguidos em chaves diferentes não se sobrescrevem, e tirar de uso só grava se ainda houver outra em uso.
 */
export async function setAiApiKeySelected(provider: AiApiKeyProviderId, keyId: string, raw: unknown, actor: Actor): Promise<AiApiKeyRingDto> {
    const { selected } = aiApiKeySelectionSchema.parse(raw)
    const doc = await loadKeyRing(provider)
    const item = findKey(doc, keyId)
    const current = selectedIdsOf(doc)
    if (selected === current.includes(keyId)) return listAiApiKeys(provider)
    if (!selected && current.length <= 1) throw new DomainError(409, `${LAST_ACTIVE_MESSAGE} tirá-la de uso`, "AI_API_KEY_LAST_ACTIVE")
    const audit = { _auditContext: { userId: actor.authId ?? actor.userId } }
    if (selected) {
        // Ids removidos que sobraram na lista saem junto (a lista guarda só chaves existentes).
        const stale = (doc?.selectedApiKeyIds ?? []).filter((id) => !current.includes(id))
        if (stale.length) await Integration.updateOne({ integrationId: integrationOf(provider) }, { $pull: { selectedApiKeyIds: { $in: stale } } })
        await updateKey(provider, keyId, {}, { $addToSet: { selectedApiKeyIds: keyId }, ...audit })
    } else {
        // Só grava se a chave ainda estiver em uso junto com outra (cliques simultâneos não zeram o rodízio).
        await updateKey(provider, keyId, { selectedApiKeyIds: { $all: [keyId], $not: { $size: 1 } } }, { $pull: { selectedApiKeyIds: keyId }, ...audit })
    }
    return finish(provider, actor, keyId, AcaoAuditoria.ATUALIZAR, { provider, name: item.name, emUso: !selected }, { provider, name: item.name, emUso: selected }, { changed: true, hasActive: true })
}

/**
 * Plano de cobrança da chave (ZC-63, portado do Opex OPE-203): Pago por uso, Assinatura ou Créditos. Só grava o plano
 * (o custo efetivo é derivado na leitura, então muda na hora; o custo de tabela gravado nas chamadas não muda). Não
 * mexe no rodízio (sem reteste nem cache limpo). Auditado, com o evento `ai-provider-keys-updated`.
 */
export async function updateAiKeyBilling(provider: AiApiKeyProviderId, keyId: string, raw: unknown, actor: Actor): Promise<AiApiKeyRingDto> {
    if (!hasKeyBilling(provider)) throw new DomainError(404, "Este provedor não tem plano de cobrança", "AI_PROVIDER_NOT_FOUND")
    const billing = aiKeyBillingSchema.parse(raw)
    const doc = await loadKeyRing(provider)
    const item = findKey(doc, keyId)
    const previous = billingOf(item.billing)
    const before = stripSetAt(previous)
    if (JSON.stringify(before) === JSON.stringify(billing)) return listAiApiKeys(provider)
    // `setAt` é o início padrão dos créditos: só renova quando a modalidade muda (editar a validade não reinicia o histórico).
    const setAt = previous.mode === billing.mode && previous.setAt ? previous.setAt : new Date().toISOString()
    const stored: StoredAiKeyBilling = { ...billing, setAt }
    await updateKey(provider, keyId, {}, { $set: { "apiKeys.$.billing": stored, "apiKeys.$.updatedAt": new Date() }, _auditContext: { userId: actor.authId ?? actor.userId } })
    const ring = await finish(provider, actor, keyId, AcaoAuditoria.ATUALIZAR, { provider, name: item.name, plano: before }, { provider, name: item.name, plano: billing }, { changed: false, hasActive: true })
    // O painel de custos (canal da IA) relê o efetivo.
    await publishToChannels([integrationChannel("ai")], AI_PROVIDER_KEYS_UPDATED_EVENT, { provider })
    return ring
}

/**
 * Remove a chave (e a tira do rodízio). A última em uso só sai quando é a ÚNICA chave do provedor (ele
 * volta ao `.env`, se houver, ou fica "Não configurado"); com outras chaves, é preciso pôr outra em uso antes.
 */
export async function removeAiApiKey(provider: AiApiKeyProviderId, keyId: string, actor: Actor): Promise<AiApiKeyRingDto> {
    const doc = await loadKeyRing(provider)
    const item = findKey(doc, keyId)
    const current = selectedIdsOf(doc)
    const isActive = current.includes(keyId)
    if (isActive && current.length === 1 && (doc?.apiKeys?.length ?? 0) > 1) throw new DomainError(409, `${LAST_ACTIVE_MESSAGE} removê-la`, "AI_API_KEY_LAST_ACTIVE")
    const clearLegacy = holdsLegacySecret(doc, item)
    // Só grava se o estado lido ainda vale: remoções (ou desmarcações) simultâneas não deixam chaves cadastradas sem nenhuma em uso.
    const stillValid = !isActive
        ? { selectedApiKeyIds: { $ne: keyId } }
        : (doc?.apiKeys?.length ?? 0) > 1
          ? { selectedApiKeyIds: { $all: [keyId], $not: { $size: 1 } } }
          : { apiKeys: { $size: 1 } }
    await updateKey(provider, keyId, stillValid, {
        $pull: { apiKeys: { id: keyId }, selectedApiKeyIds: keyId },
        ...(clearLegacy ? { $unset: { [LEGACY_SECRET_PATH]: "" } } : {}),
        _auditContext: { userId: actor.authId ?? actor.userId },
    })
    const remaining = current.filter((id) => id !== keyId)
    return finish(provider, actor, keyId, AcaoAuditoria.EXCLUIR, { provider, name: item.name, emUso: isActive }, undefined, { changed: isActive, hasActive: remaining.length > 0 })
}
