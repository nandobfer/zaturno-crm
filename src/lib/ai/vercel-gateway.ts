import type { LanguageModel } from "ai"
import { debugFetch, integrationDebug, sdkDebugFetch } from "@/lib/integrations/debug"
import { createKeyFailoverFetch, fetchWithKeyFailover, getAllAiProviderKeys, requireAiProviderKeyOrder, type AiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import type { AiModelDto } from "./providers"
import { toVercelGatewayCredits, toVercelGatewayModels, VERCEL_GATEWAY_CREDITS_URL, VERCEL_GATEWAY_MODELS_URL, vercelGatewayStatusMessage, type VercelGatewayRawModel } from "./vercel-gateway-models"

/**
 * Vercel AI Gateway — SOMENTE servidor. Modelos de vários provedores (`provedor/modelo`) pelas
 * chaves em uso do chaveiro (rodízio com troca em falha), pelo `@ai-sdk/gateway`. O custo cobrado vem
 * em cada resposta (`vercel-gateway-models.ts`); o saldo, de `GET /v1/credits` por chave (REST, com
 * sinal), somado entre todas as chaves cadastradas.
 */

const LABEL = "Vercel AI Gateway"

function networkError(error: unknown): AiProviderError {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) return new AiProviderError("A consulta ao Vercel AI Gateway foi interrompida ou excedeu o tempo limite")
    return new AiProviderError(`Não foi possível conectar ao Vercel AI Gateway: ${error instanceof Error ? error.message : String(error)}`)
}

/** Cliente do Gateway com o rodízio das chaves em uso; `currentKeyId` é a chave que respondeu (consumo). */
async function gatewayProvider() {
    const keys = createKeyFailoverFetch({ order: await requireAiProviderKeyOrder("vercel-gateway"), label: LABEL, baseFetch: sdkDebugFetch(integrationDebug("ai_vercel_gateway"), LABEL) })
    const { createGateway } = await import("@ai-sdk/gateway")
    return { provider: createGateway({ apiKey: keys.initialApiKey, fetch: keys.fetch }), currentKeyId: () => keys.current().id }
}

/** GET com a chave dada (`key`) ou com o rodízio (troca em falha). */
async function gatewayGet(url: string, signal?: AbortSignal, key?: AiProviderKey): Promise<Response> {
    try {
        return (
            await fetchWithKeyFailover(
                "vercel-gateway",
                (attempt) => debugFetch(integrationDebug("ai_vercel_gateway"), LABEL, url, { headers: { Authorization: `Bearer ${attempt.apiKey}`, Accept: "application/json" }, cache: "no-store", signal }),
                { keys: key ? [key] : undefined },
            )
        ).response
    } catch (error) {
        if (error instanceof AiProviderError) throw error
        throw networkError(error)
    }
}

export async function listVercelGatewayModels(signal?: AbortSignal, key?: AiProviderKey): Promise<AiModelDto[]> {
    const res = await gatewayGet(VERCEL_GATEWAY_MODELS_URL, signal, key)
    const known = vercelGatewayStatusMessage(res.status)
    if (known) throw new AiProviderError(known)
    if (!res.ok) throw new AiProviderError(`O Vercel AI Gateway respondeu HTTP ${res.status} ao listar os modelos`)
    const body = (await res.json()) as { data?: VercelGatewayRawModel[] }
    return toVercelGatewayModels(Array.isArray(body.data) ? body.data : [])
}

/**
 * Saldo de créditos e total já usado da conta (USD). Exige chave válida e não consome crédito. Lido pela
 * REST (`/v1/credits`, mesmo caminho do SDK) para observar o `signal` de quem chamou — o teste de
 * conexão tem teto de tempo e a aba Consumo é cancelável.
 */
export async function getVercelGatewayCredits(signal?: AbortSignal, key?: AiProviderKey): Promise<{ balance: number | null; totalUsed: number | null }> {
    const res = await gatewayGet(VERCEL_GATEWAY_CREDITS_URL, signal, key)
    const known = vercelGatewayStatusMessage(res.status)
    if (known) throw new AiProviderError(known)
    if (!res.ok) throw new AiProviderError(`O Vercel AI Gateway respondeu HTTP ${res.status} ao consultar os créditos`)
    return toVercelGatewayCredits(await res.json())
}

export interface VercelGatewayCreditsTotal {
    /** Soma dos saldos (USD) das chaves que responderam; `null` = nenhuma informou. */
    balance: number | null
    /** Soma do total usado (USD) das chaves que responderam; `null` = nenhuma informou. */
    totalUsed: number | null
    /** Quantas chaves entraram na consulta, quantas responderam e as que falharam (sem segredo). */
    keys: { total: number; ok: number; failures: { name: string; message: string }[] }
}

const sumOf = (values: readonly (number | null)[]): number | null => (values.some((value) => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null)

/**
 * Saldo e total usado somando TODAS as chaves cadastradas (em uso ou não; chaveiro vazio → a do
 * `.env`). A chave que falha fica fora da soma e aparece em `keys.failures`; todas falhando → erro.
 * Duas chaves do mesmo time devolvem o mesmo saldo e são somadas em dobro (a resposta não permite
 * distinguir).
 */
export async function getVercelGatewayCreditsTotal(signal?: AbortSignal): Promise<VercelGatewayCreditsTotal> {
    const keys = await getAllAiProviderKeys("vercel-gateway")
    if (keys.length === 0) throw new AiProviderError("Vercel AI Gateway sem chave de API: cadastre uma chave em Integrações › Inteligência artificial › Vercel AI Gateway")
    const results = await Promise.allSettled(keys.map((key) => getVercelGatewayCredits(signal, key)))
    const ok: { balance: number | null; totalUsed: number | null }[] = []
    const failures: { name: string; message: string }[] = []
    results.forEach((result, index) => {
        if (result.status === "fulfilled") ok.push(result.value)
        else failures.push({ name: keys[index]!.name, message: result.reason instanceof AiProviderError ? result.reason.message : "falha ao consultar" })
    })
    if (ok.length === 0) throw new AiProviderError(failures.length === 1 ? failures[0]!.message : `Nenhuma chave do Vercel AI Gateway respondeu: ${failures.map((failure) => `“${failure.name}” (${failure.message})`).join(", ")}`)
    return { balance: sumOf(ok.map((item) => item.balance)), totalUsed: sumOf(ok.map((item) => item.totalUsed)), keys: { total: keys.length, ok: ok.length, failures } }
}

/** Confere a chave pelos créditos: a lista de modelos é pública e não prova nada. `key` confere só aquela chave. */
export async function verifyVercelGatewayKey(signal?: AbortSignal, key?: AiProviderKey): Promise<void> {
    await getVercelGatewayCredits(signal, key)
}

export async function createVercelGatewayModel(modelId: string): Promise<{ model: LanguageModel; currentKeyId: () => string | null }> {
    const { provider, currentKeyId } = await gatewayProvider()
    return { model: provider(modelId), currentKeyId }
}
