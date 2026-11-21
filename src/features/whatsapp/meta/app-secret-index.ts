import { decryptSecret } from "@/lib/crypto/secretBox"
import { dbConnect } from "@/lib/db"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { getIntegrationConfig } from "@/lib/integrations/config"
import { logger } from "@/lib/logger"
import type { WebhookEntryOrigin } from "./webhook-origins"

/**
 * Segredos candidatos para validar a assinatura do webhook (regra AS-5 do orquestrador antigo):
 * índice em memória `phone_number_id → App Secrets` e `WABA → App Secrets`, montado dos cadastros de
 * número de todas as empresas. TTL de 30 s, single-flight e geração (uma leitura antiga não
 * repopula o cache depois de `invalidateAppSecretIndex`); leitura com falha nunca vai para o cache.
 *
 * `resolveWebhookSecretGroups` devolve um grupo por id conhecido de cada entry (número e WABA) e um
 * grupo "global" (App Secret do Zaturno, da integração Meta) para entry sem id conhecido. O
 * autenticador só aceita se TODO grupo tiver um segredo que bate: num corpo misto o segredo do
 * número A não autentica a entry do número B. Segredo indecifrável é ignorado com aviso, mas o
 * número continua "conhecido" (recebe 401 até o segredo ser recadastrado).
 */

export const APP_SECRET_INDEX_TTL_MS = 30_000

interface SecretIndex {
    byPhone: Map<string, string[]>
    byWaba: Map<string, string[]>
    loadedAt: number
}

let cache: SecretIndex | null = null
let inflight: Promise<SecretIndex> | null = null
let generation = 0

export function invalidateAppSecretIndex(): void {
    generation += 1
    cache = null
    inflight = null
}

function push(map: Map<string, string[]>, key: string, secret: string | null) {
    const list = map.get(key) ?? []
    if (secret && !list.includes(secret)) list.push(secret)
    map.set(key, list)
}

async function build(): Promise<SecretIndex> {
    await dbConnect()
    const rows = (await WhatsAppNumber.find({}).select({ companyId: 1, phoneNumberId: 1, wabaId: 1, appSecret: 1 }).lean()) as Array<Pick<IWhatsAppNumber, "companyId" | "phoneNumberId" | "wabaId" | "appSecret">>
    const index: SecretIndex = { byPhone: new Map(), byWaba: new Map(), loadedAt: Date.now() }
    for (const row of rows) {
        let secret: string | null = null
        try {
            secret = decryptSecret(row.appSecret)
        } catch {
            logger.warn({ companyId: String(row.companyId) }, "[meta] App Secret do número não pôde ser decifrado (webhook)")
        }
        push(index.byPhone, row.phoneNumberId, secret)
        push(index.byWaba, row.wabaId, secret)
    }
    return index
}

async function loadIndex(now = Date.now()): Promise<SecretIndex> {
    if (cache && now - cache.loadedAt < APP_SECRET_INDEX_TTL_MS) return cache
    if (inflight) return inflight
    const started = generation
    const promise = build()
        .then((index) => {
            if (started === generation) cache = index
            return index
        })
        .finally(() => {
            if (inflight === promise) inflight = null
        })
    inflight = promise
    return promise
}

export interface SecretGroup {
    /** `phone:{id}`, `waba:{id}` ou `global`. */
    id: string
    secrets: string[]
}

export async function resolveWebhookSecretGroups(origins: WebhookEntryOrigin[]): Promise<SecretGroup[]> {
    const index = await loadIndex()
    let globalSecret: string | null = null
    try {
        globalSecret = (await getIntegrationConfig("meta")).zaturnoAppSecret ?? null
    } catch {
        globalSecret = null
    }
    const groups = new Map<string, SecretGroup>()
    const add = (id: string, secrets: string[]) => {
        if (!groups.has(id)) groups.set(id, { id, secrets })
    }
    const entries = origins.length > 0 ? origins : [{ wabaId: null, phoneNumberIds: [] }]
    for (const origin of entries) {
        let known = false
        for (const phone of origin.phoneNumberIds) {
            const secrets = index.byPhone.get(phone)
            if (secrets) {
                add(`phone:${phone}`, secrets)
                known = true
            }
        }
        if (origin.wabaId) {
            const secrets = index.byWaba.get(origin.wabaId)
            if (secrets) {
                add(`waba:${origin.wabaId}`, secrets)
                known = true
            }
        }
        if (!known) add("global", globalSecret ? [globalSecret] : [])
    }
    return [...groups.values()]
}
