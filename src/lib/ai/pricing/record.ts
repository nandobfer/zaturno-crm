import { loggerFor } from "@/lib/logger"
import type { AiBilling, AiStepCost } from "@nandobfer/integracoes/modules/integrations/ia/ai/provider-cost"
import { priceCall, type StepLike } from "./call"
import { missingCost } from "./compute"
import type { ListCost, TokenDetails } from "./types"
import { tokenDetailsOf, tokensFromUsage, type SdkStepUsage } from "./usage"

/**
 * Campos de custo do registro de consumo (ZC-63) — SOMENTE servidor, ponto único usado pela geração, pelo turno do
 * Agente Assistente, pelo JEV e pela transcrição. Monta o preço do modelo (catálogos em cache) e o custo de tabela da
 * chamada. Nunca lança: falha vira chamada sem preço, com o motivo (o uso de IA não pode quebrar por telemetria).
 */

export interface CallCostFields {
    listCost: ListCost
    tokenDetails: TokenDetails
    /** OpenCode Go: o informado pela resposta. */
    billing: AiBilling | null
    /** OpenCode Go: `cost + allowance` (custo cobrado informado); `undefined` = não mexe no `costUsd`. */
    costUsd?: number | null
}

export async function callCostFields(input: { provider: string; model: string; startedAt: Date; steps?: readonly StepLike[] | null; totalUsage?: SdkStepUsage | null; goCost?: AiStepCost | null }): Promise<CallCostFields> {
    const billing = input.goCost?.billing ?? null
    const goFields = input.provider === "opencode-go" ? { costUsd: input.goCost?.costUsd ?? null } : {}
    try {
        const { createStepPricer } = await import("./server")
        const pricer = await createStepPricer({ provider: input.provider, model: input.model })
        return { ...priceCall({ pricer, provider: input.provider, at: input.startedAt, steps: input.steps, totalUsage: input.totalUsage, billing }), billing, ...goFields }
    } catch (error) {
        loggerFor({ module: "ai", feature: "pricing" }).warn({ provider: input.provider, model: input.model, err: error instanceof Error ? error.message : String(error) }, "[ai] falha ao calcular o custo de tabela")
        return { listCost: missingCost("Falha ao calcular o custo de tabela"), tokenDetails: tokenDetailsOf(tokensFromUsage(input.totalUsage)), billing, ...goFields }
    }
}
