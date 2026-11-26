import type { AiModelDto } from "./providers"

/**
 * Vercel AI Gateway (módulo PURO): converte a lista `GET /v1/models` do Gateway em modelos do CRM e
 * lê o custo cobrado que o Gateway informa em cada etapa da geração (`providerMetadata.gateway.cost`).
 */

export const VERCEL_GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh"
export const VERCEL_GATEWAY_MODELS_URL = `${VERCEL_GATEWAY_BASE_URL}/v1/models`
/** Saldo da conta (mesmo caminho do `getCredits()` do SDK, que não aceita sinal). */
export const VERCEL_GATEWAY_CREDITS_URL = `${VERCEL_GATEWAY_BASE_URL}/v1/credits`

/** Esforços de raciocínio que a AI SDK aceita (opção `reasoning`); o Gateway informa quais cada modelo usa. */
export const VERCEL_GATEWAY_REASONING_LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh"] as const
export type VercelGatewayReasoningLevel = (typeof VERCEL_GATEWAY_REASONING_LEVELS)[number]

export function isVercelGatewayReasoningLevel(value: string): value is VercelGatewayReasoningLevel {
    return (VERCEL_GATEWAY_REASONING_LEVELS as readonly string[]).includes(value)
}

/** Modelo como o Gateway devolve (só os campos usados). */
export interface VercelGatewayRawModel {
    id: string
    name?: string
    type?: string
    owned_by?: string
    context_window?: number
    reasoning_options?: { type?: string; values?: string[] }[]
}

/** Só modelos de linguagem (texto): o Gateway também lista embedding, imagem, vídeo, voz etc. */
export function isUsableVercelGatewayModel(raw: VercelGatewayRawModel): boolean {
    return typeof raw?.id === "string" && raw.id.includes("/") && (!raw.type || raw.type === "language")
}

export function toVercelGatewayModel(raw: VercelGatewayRawModel): AiModelDto {
    const efforts = (raw.reasoning_options ?? []).filter((option) => option?.type === "effort").flatMap((option) => option.values ?? [])
    return {
        id: raw.id,
        name: raw.name || raw.id,
        variants: [...new Set(efforts.filter(isVercelGatewayReasoningLevel))],
        group: raw.owned_by || raw.id.split("/")[0] || null,
        contextWindow: typeof raw.context_window === "number" ? raw.context_window : null,
    }
}

export function toVercelGatewayModels(list: readonly VercelGatewayRawModel[]): AiModelDto[] {
    return list.filter(isUsableVercelGatewayModel).map(toVercelGatewayModel).sort((a, b) => a.id.localeCompare(b.id))
}

/** Número em USD vindo do Gateway (texto como `"0.00849"` ou número); inválido = `null`. */
export function parseUsd(value: unknown): number | null {
    const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN
    return Number.isFinite(number) && number >= 0 ? number : null
}

interface StepWithMetadata {
    providerMetadata?: Record<string, unknown> | undefined
}

/**
 * Custo cobrado de uma geração = soma do `cost` informado pelo Gateway em cada etapa (o laço de
 * ferramentas tem várias). Uma etapa sem custo (ou com valor inválido) deixa a chamada inteira SEM
 * custo (`null`) — nunca subestima nem vira zero. BYOK informa `"0"`, que é custo conhecido.
 */
export function gatewayCostOf(steps: readonly StepWithMetadata[] | null | undefined): number | null {
    if (!steps || steps.length === 0) return null
    let total = 0
    for (const step of steps) {
        const gateway = step?.providerMetadata?.gateway
        const cost = gateway && typeof gateway === "object" ? parseUsd((gateway as Record<string, unknown>).cost) : null
        if (cost === null) return null
        total += cost
    }
    return total
}

/** `{"balance":"95.5","total_used":"4.5"}` do `/v1/credits` (números em texto). */
export function toVercelGatewayCredits(body: unknown): { balance: number | null; totalUsed: number | null } {
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {}
    return { balance: parseUsd(record.balance), totalUsed: parseUsd(record.total_used ?? record.totalUsed) }
}

/** Mensagens acionáveis (pt-BR, sem a chave) para os status HTTP do Gateway. */
export function vercelGatewayStatusMessage(status: number): string | null {
    if (status === 401 || status === 403) return `O Vercel AI Gateway recusou a chave (HTTP ${status}): confira a chave em Integrações › Inteligência artificial › Vercel AI Gateway`
    if (status === 402) return "Sem créditos no Vercel AI Gateway (HTTP 402): recarregue os créditos da conta"
    if (status === 429) return "Limite do Vercel AI Gateway atingido (HTTP 429): aguarde e tente de novo"
    return null
}
