import type { AiBilling } from "@nandobfer/integracoes/modules/integrations/ia/ai/provider-cost"
import { parseUsd } from "@nandobfer/integracoes/modules/integrations/ia/ai/vercel-gateway-models"
import { roundUsd } from "./compute"
import type { StepPricer } from "./server"
import type { ListCost, PriceTierLabel, TokenDetails } from "./types"
import { tokenDetailsOf, tokensFromUsage, type SdkStepUsage } from "./usage"

/**
 * Custo de tabela de uma chamada inteira (ZC-63, módulo PURO; só no CRM, que grava uma linha por chamada e não por
 * passo como o Opex). Cada etapa do laço de ferramentas é cobrada com a própria `usage` (a faixa de contexto vale por
 * etapa) e o total vai para o registro. A hora de início da chamada vale para todas as etapas (janela de pico do
 * DeepSeek). Uma etapa sem preço deixa a chamada inteira sem preço, com o motivo — nunca subestima nem vira zero.
 *
 * OpenCode Go: o `list_cost` informado pela resposta (somado entre as respostas da chamada) é o custo de tabela.
 * Vercel AI Gateway: o `gateway.cost` de cada etapa; "0" (BYOK) ou ausente usa o catálogo do Gateway.
 */

export interface StepLike {
    usage?: SdkStepUsage | null
    providerMetadata?: Record<string, unknown> | undefined
}

export interface PricedCall {
    listCost: ListCost
    tokenDetails: TokenDetails
}

const TIER_RANK: Record<PriceTierLabel, number> = { "off-peak": 0, peak: 1, "long-context": 2 }

const addNullable = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0))

function sumDetails(list: readonly TokenDetails[]): TokenDetails {
    return list.reduce<TokenDetails>(
        (total, item) => ({
            noCache: addNullable(total.noCache, item.noCache),
            cacheRead: addNullable(total.cacheRead, item.cacheRead),
            cacheWrite: addNullable(total.cacheWrite, item.cacheWrite),
            output: addNullable(total.output, item.output),
            reasoning: addNullable(total.reasoning, item.reasoning),
        }),
        { noCache: null, cacheRead: null, cacheWrite: null, output: null, reasoning: null },
    )
}

/** Custo do Gateway informado na etapa (`providerMetadata.gateway.cost`); `null` = não informado. */
export function gatewayStepCost(step: StepLike): number | null {
    const gateway = step.providerMetadata?.gateway
    return gateway && typeof gateway === "object" ? parseUsd((gateway as Record<string, unknown>).cost) : null
}

export function priceCall(input: { pricer: StepPricer; provider: string; at: Date; steps?: readonly StepLike[] | null; totalUsage?: SdkStepUsage | null; billing?: AiBilling | null }): PricedCall {
    const { pricer, provider, at, billing } = input
    const total = tokensFromUsage(input.totalUsage)
    const steps = (input.steps ?? []).filter((step) => step?.usage)
    if (provider === "opencode-go" || !steps.length) {
        const reported = provider === "vercel-gateway" && input.steps?.length ? gatewayCallCost(input.steps) : null
        return { listCost: pricer.price(total, at, billing ?? null, reported), tokenDetails: tokenDetailsOf(total) }
    }
    const priced = steps.map((step) => {
        const tokens = tokensFromUsage(step.usage)
        return { cost: pricer.price(tokens, at, billing ?? null, provider === "vercel-gateway" ? gatewayStepCost(step) : null), details: tokenDetailsOf(tokens) }
    })
    const tokenDetails = sumDetails(priced.map((item) => item.details))
    const missing = priced.find((item) => item.cost.usd === null)
    if (missing) return { listCost: missing.cost, tokenDetails }
    const first = priced[0]!.cost
    const tier = priced.reduce<PriceTierLabel | null>((best, item) => {
        const label = item.cost.price?.tier ?? null
        return label && (!best || TIER_RANK[label] > TIER_RANK[best]) ? label : best
    }, null)
    const usd = roundUsd(priced.reduce((sum, item) => sum + (item.cost.usd ?? 0), 0))
    return { listCost: { ...first, usd, price: first.price ? { ...first.price, tier } : null }, tokenDetails }
}

/** Soma do custo do Gateway nas etapas; uma etapa sem custo deixa a soma desconhecida. */
function gatewayCallCost(steps: readonly StepLike[]): number | null {
    let sum = 0
    for (const step of steps) {
        const cost = gatewayStepCost(step)
        if (cost === null) return null
        sum += cost
    }
    return sum
}
