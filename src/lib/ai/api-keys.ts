import { decryptSecret, isEncryptedSecret } from "@/lib/crypto/secretBox"
import { getIntegration, selectedApiKeysOf } from "@/lib/integrations/config"
import { loadStoredIntegration, type StoredApiKey } from "@/lib/integrations/store"
import { loggerFor } from "@/lib/logger"
import { AiProviderError } from "./errors"
import { AiKeysExhaustedError, isKeyFailureStatus, keyFailuresMessage, rotateFrom, type KeyFailure } from "./key-rotation"
import { getAiProvider, type AiProviderId } from "./providers"

/**
 * Chaves de API dos provedores de IA (SOMENTE servidor, ZC-53, portado do Opex). Os clientes usam o
 * segredo na chamada e o `id` para atribuir o consumo à chave (`apiKeyId` dos logs de uso). Com várias
 * chaves em uso, cada geração (ou chamada avulsa) começa na próxima chave do rodízio e, se a chave
 * falhar (401/402/403/429), tenta a seguinte antes de devolver o erro.
 *
 * Chaveiro vazio: o rodízio é a chave do `.env` legado (`id: null`, consumo "sem chave identificada").
 */
export interface AiProviderKey {
    /** Id da chave do chaveiro; `null` = chave do `.env`. */
    id: string | null
    name: string
    apiKey: string
}

/** Nome exibido da chave do `.env` (mensagens de falha e conferência por chave). */
export const ENV_KEY_NAME = "Chave do .env"

/** Logger sob demanda: módulos que mockam o logger sem `loggerFor` também importam este arquivo. */
const log = () => loggerFor({ module: "ai", feature: "api-keys" })

function decrypt(item: StoredApiKey | null | undefined): AiProviderKey | null {
    if (!item || !isEncryptedSecret(item.secret)) return null
    let apiKey: string
    try {
        apiKey = decryptSecret(item.secret)
    } catch {
        return null
    }
    return apiKey.trim() ? { id: item.id, name: item.name, apiKey } : null
}

async function envKey(providerId: AiProviderId): Promise<AiProviderKey[]> {
    const resolved = await getIntegration(getAiProvider(providerId).integrationId)
    const apiKey = (resolved.values as { apiKey?: string }).apiKey?.trim()
    return resolved.secretSources.apiKey === "env" && apiKey ? [{ id: null, name: ENV_KEY_NAME, apiKey }] : []
}

function decryptAll(providerId: AiProviderId, items: readonly StoredApiKey[], what: string): AiProviderKey[] {
    const keys: AiProviderKey[] = []
    for (const item of items) {
        const key = decrypt(item)
        if (key) keys.push(key)
        else log().warn({ provider: providerId, keyId: item.id }, `[ai] chave ${what} não decifra; fica de fora`)
    }
    return keys
}

/** Chaves em uso (rodízio), decifradas; a que não decifra fica de fora (com log, sem o segredo). Chaveiro vazio → `.env`. */
export async function getAiProviderKeyPool(providerId: AiProviderId): Promise<AiProviderKey[]> {
    const stored = await loadStoredIntegration(getAiProvider(providerId).integrationId)
    if (!stored?.apiKeys?.length) return envKey(providerId)
    return decryptAll(providerId, selectedApiKeysOf(stored), "em uso")
}

/** Todas as chaves cadastradas (em uso ou não), decifradas; chaveiro vazio → `.env`. Ex.: soma dos créditos do Gateway. */
export async function getAllAiProviderKeys(providerId: AiProviderId): Promise<AiProviderKey[]> {
    const stored = await loadStoredIntegration(getAiProvider(providerId).integrationId)
    if (!stored?.apiKeys?.length) return envKey(providerId)
    const items = [...stored.apiKeys].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id.localeCompare(b.id))
    return decryptAll(providerId, items, "cadastrada")
}

/**
 * Uma chave do chaveiro pelo id (em uso ou não), decifrada; `null` se não existe ou não decifra. Só servidor: usada
 * pela leitura das APIs de cota das assinaturas (ZC-63), nunca devolvida ao navegador.
 */
export async function getAiProviderKeyById(providerId: AiProviderId, keyId: string): Promise<AiProviderKey | null> {
    const stored = await loadStoredIntegration(getAiProvider(providerId).integrationId)
    return decrypt(stored?.apiKeys?.find((item) => item.id === keyId))
}

/** Cursor do rodízio por provedor (por processo). */
const cursors = new Map<string, number>()

/** Ordem desta geração/chamada: começa na próxima chave do rodízio e avança o cursor. */
export function nextKeyOrder<T>(providerId: string, pool: readonly T[]): T[] {
    const cursor = cursors.get(providerId) ?? 0
    cursors.set(providerId, cursor + 1)
    return rotateFrom(pool, cursor)
}

/** Só para testes: zera o rodízio. */
export function resetAiKeyRotation(): void {
    cursors.clear()
}

/** Ordem das chaves em uso desta geração/chamada, ou erro acionável em pt-BR (sem chave = não configurado). */
export async function requireAiProviderKeyOrder(providerId: AiProviderId): Promise<AiProviderKey[]> {
    const pool = await getAiProviderKeyPool(providerId)
    if (pool.length === 0) {
        const name = getAiProvider(providerId).name
        throw new AiProviderError(`${name} sem chave de API em uso: cadastre e escolha uma chave em Integrações › Inteligência artificial › ${name}`)
    }
    return nextKeyOrder(providerId, pool)
}

export { AiKeysExhaustedError, keysExhaustedFrom } from "./key-rotation"

/**
 * Tenta as chaves na ordem. Com uma chave só, a resposta volta sem alteração (comportamento de antes
 * do rodízio). Com várias, falha de chave cancela o corpo e passa para a próxima; todas falhando lança
 * `AiKeysExhaustedError` com a lista. Erro que não é da chave (5xx, rede, abort) não troca de chave.
 */
async function attemptKeys(order: readonly AiProviderKey[], label: string, call: (key: AiProviderKey) => Promise<Response>): Promise<{ response: Response; key: AiProviderKey }> {
    const failures: KeyFailure[] = []
    for (const key of order) {
        const response = await call(key)
        if (order.length === 1 || !isKeyFailureStatus(response.status)) return { response, key }
        failures.push({ name: key.name, status: response.status })
        log().warn({ label, keyId: key.id, status: response.status }, "[ai] chave falhou; tentando a próxima do rodízio")
        await response.body?.cancel().catch(() => undefined)
    }
    throw new AiKeysExhaustedError(keyFailuresMessage(label, failures), failures, order[order.length - 1]!.id)
}

/**
 * Chamada direta (listar modelos, JEV, catálogo do Go) com troca de chave em falha. `keys` fixa as
 * chaves (ex.: conferir uma chave só no teste); sem ele, usa a próxima ordem do rodízio.
 */
export async function fetchWithKeyFailover(
    providerId: AiProviderId,
    call: (key: AiProviderKey) => Promise<Response>,
    options: { keys?: readonly AiProviderKey[] } = {},
): Promise<{ response: Response; key: AiProviderKey }> {
    const order = options.keys?.length ? options.keys : await requireAiProviderKeyOrder(providerId)
    return attemptKeys(order, getAiProvider(providerId).name, call)
}

/**
 * Corpo que pode ser reenviado a outra chave: as SDKs mandam JSON em string; a transcrição da OpenAI
 * manda `FormData` (o `fetch` serializa de novo a cada envio), por isso `FormData` e `Blob` também
 * entram (divergência do Opex, que não transcreve).
 */
function isReplayable(body: BodyInit | null | undefined): boolean {
    return (
        body == null ||
        typeof body === "string" ||
        body instanceof ArrayBuffer ||
        ArrayBuffer.isView(body) ||
        body instanceof URLSearchParams ||
        body instanceof FormData ||
        body instanceof Blob
    )
}

function swapSecret(headers: Headers, from: string, to: string): void {
    if (from === to) return
    const touched: [string, string][] = []
    headers.forEach((value, name) => {
        if (value.includes(from)) touched.push([name, value.split(from).join(to)])
    })
    for (const [name, value] of touched) headers.set(name, value)
}

export interface KeyFailoverFetch {
    /** `fetch` para a SDK da AI SDK. */
    fetch: typeof fetch
    /** Segredo com que a SDK é criada (a primeira chave da ordem); o `fetch` troca pelo da tentativa. */
    initialApiKey: string
    /** Chave atual da geração: a que respondeu por último (o consumo é atribuído a ela). */
    current: () => AiProviderKey
}

/**
 * `fetch` das SDKs com rodízio e troca de chave: a SDK põe o segredo inicial no cabeçalho dela
 * (`Authorization: Bearer`, `x-api-key`, `x-goog-api-key`) e cada tentativa troca esse segredo, em
 * todos os cabeçalhos, pelo da chave da vez (`applyKey` acrescenta cabeçalhos próprios, como o Go). A
 * chave que respondeu fica fixa para os próximos passos da geração.
 */
export function createKeyFailoverFetch(options: { order: readonly AiProviderKey[]; label: string; baseFetch?: typeof fetch; applyKey?: (headers: Headers, key: AiProviderKey) => void }): KeyFailoverFetch {
    const { order, label } = options
    if (order.length === 0) throw new AiProviderError(`${label} sem chave de API em uso`)
    const initial = order[0]!
    let current = initial
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const replayable = !(input instanceof Request) && isReplayable(init?.body)
        const attempts = replayable ? [current, ...order.filter((key) => key !== current)] : [current]
        const { response, key } = await attemptKeys(attempts, label, (key) => {
            const headers = new Headers(init?.headers)
            swapSecret(headers, initial.apiKey, key.apiKey)
            options.applyKey?.(headers, key)
            return (options.baseFetch ?? globalThis.fetch)(input, { ...init, headers })
        })
        current = key
        return response
    }) as typeof fetch
    return { fetch: fetchImpl, initialApiKey: initial.apiKey, current: () => current }
}
