import type { ICampaign } from "@/lib/db/models/Campaign"
import { brasiliaDayEnd } from "@/features/offers/constants"
import { loadDashboardSettings } from "@/features/dashboard-settings/services/dashboard-settings-service"
import type { GoalStatus } from "../constants"
import { goalActuals } from "../utils/goal-progress"
import { expectedPace, goalStatus, goalTiming } from "../utils/goal-status"
import { loadCampaignClientRows } from "./campaign-client-rows"
import { FROZEN_STATUSES } from "./campaign-goal-timing"

/**
 * Meta financeira de várias campanhas (comparativo da aba Campanhas e card de Resultados), com a
 * MESMA regra do detalhe da campanha: valor convertido dos clientes do público até a data fim.
 * Só campanhas com meta financeira; antes da aprovação o realizado é `null`.
 */

export interface FinancialGoalSummary {
    valor: number
    realizado: number | null
    /** Realizado ÷ meta (0–1+). */
    progresso: number | null
    status: GoalStatus | null
}

export type SummaryCampaign = Pick<ICampaign, "_id" | "status" | "periodo" | "metas">

const CONCURRENCY = 4

export async function financialGoalSummaries(companyId: string, campaigns: readonly SummaryCampaign[], now = new Date()): Promise<Map<string, FinancialGoalSummary>> {
    const result = new Map<string, FinancialGoalSummary>()
    const withGoal = campaigns.flatMap((campaign) => {
        const meta = (campaign.metas ?? []).find((item) => item.metrica === "financeira")
        return meta ? [{ campaign, valor: meta.valor }] : []
    })
    if (!withGoal.length) return result
    // Volumes não entram na meta: sem indicadores, as linhas não consultam produtos.
    const settings = { ...(await loadDashboardSettings(companyId)), indicadoresVolume: [] }
    for (let index = 0; index < withGoal.length; index += CONCURRENCY) {
        await Promise.all(
            withGoal.slice(index, index + CONCURRENCY).map(async ({ campaign, valor }) => {
                let realizado: number | null = null
                if (FROZEN_STATUSES.includes(campaign.status)) {
                    const { rows } = await loadCampaignClientRows(companyId, campaign._id, settings, now)
                    realizado = goalActuals(rows, campaign.periodo?.fim ? brasiliaDayEnd(campaign.periodo.fim) : null).financeira
                }
                const timing = goalTiming({ status: campaign.status, periodo: campaign.periodo }, now)
                const ritmoEsperado = expectedPace("financeira", valor, timing)
                result.set(String(campaign._id), {
                    valor,
                    realizado,
                    progresso: realizado === null || valor <= 0 ? null : realizado / valor,
                    status: goalStatus({ manual: false, valor, realizado, ritmoEsperado }, timing.phase),
                })
            }),
        )
    }
    return result
}
