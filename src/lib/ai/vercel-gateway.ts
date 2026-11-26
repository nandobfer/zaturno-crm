import type { LanguageModel } from "ai"
import { debugFetch, integrationDebug, sdkDebugFetch } from "@/lib/integrations/debug"
import { requireAiProviderKey } from "./api-keys"
import { AiProviderError } from "./errors"
import type { AiModelDto } from "./providers"
import { toVercelGatewayCredits, toVercelGatewayModels, VERCEL_GATEWAY_CREDITS_URL, VERCEL_GATEWAY_MODELS_URL, vercelGatewayStatusMessage, type VercelGatewayRawModel } from "./vercel-gateway-models"

/**
 * Vercel AI Gateway — SOMENTE servidor. Modelos de vários provedores (`provedor/modelo`) por uma
 * única chave (chave em uso do chaveiro), pelo `@ai-sdk/gateway`. O custo cobrado vem em cada
 * resposta (`vercel-gateway-models.ts`); o saldo da conta, de `GET /v1/credits` (REST, com sinal).
 */

const LABEL = "Vercel AI Gateway"

function networkError(error: unknown): AiProviderError {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) return new AiProviderError("A consulta ao Vercel AI Gateway foi interrompida ou excedeu o tempo limite")
    return new AiProviderError(`Não foi possível conectar ao Vercel AI Gateway: ${error instanceof Error ? error.message : String(error)}`)
}

async function gatewayProvider() {
    const { apiKey, apiKeyId } = await requireAiProviderKey("vercel-gateway")
    const { createGateway } = await import("@ai-sdk/gateway")
    return { provider: createGateway({ apiKey, fetch: sdkDebugFetch(integrationDebug("ai_vercel_gateway"), LABEL) }), apiKeyId }
}

export async function listVercelGatewayModels(signal?: AbortSignal): Promise<AiModelDto[]> {
    const { apiKey } = await requireAiProviderKey("vercel-gateway")
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_vercel_gateway"), LABEL, VERCEL_GATEWAY_MODELS_URL, { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }, cache: "no-store", signal })
    } catch (error) {
        throw networkError(error)
    }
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
export async function getVercelGatewayCredits(signal?: AbortSignal): Promise<{ balance: number | null; totalUsed: number | null }> {
    const { apiKey } = await requireAiProviderKey("vercel-gateway")
    let res: Response
    try {
        res = await debugFetch(integrationDebug("ai_vercel_gateway"), LABEL, VERCEL_GATEWAY_CREDITS_URL, { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }, cache: "no-store", signal })
    } catch (error) {
        throw networkError(error)
    }
    const known = vercelGatewayStatusMessage(res.status)
    if (known) throw new AiProviderError(known)
    if (!res.ok) throw new AiProviderError(`O Vercel AI Gateway respondeu HTTP ${res.status} ao consultar os créditos`)
    return toVercelGatewayCredits(await res.json())
}

/** Confere a chave pelos créditos: a lista de modelos é pública e não prova nada. */
export async function verifyVercelGatewayKey(signal?: AbortSignal): Promise<void> {
    await getVercelGatewayCredits(signal)
}

export async function createVercelGatewayModel(modelId: string): Promise<{ model: LanguageModel; apiKeyId: string | null }> {
    const { provider, apiKeyId } = await gatewayProvider()
    return { model: provider(modelId), apiKeyId }
}
