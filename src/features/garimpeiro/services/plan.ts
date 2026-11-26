import { getCompanyPlanContext } from "@/features/company-plan/services/company-plan-service"
import { assertCanAdd, assertQuotaAvailable, consumeQuota, PlanLimitError, releaseQuota, type QuotaReservation } from "@/features/company-plan/services/plan-limits"
import { planLimitOf } from "@/features/company-plan/utils/resolve"
import { GARIMPEIRO_COMPANY_FEATURES, GARIMPEIRO_PLAN_FEATURE_IDS, GARIMPEIRO_RUN_FEATURES } from "@/features/plans/features"
import { loggerFor } from "@/lib/logger"
import type { GarimpeiroAvailabilityDto } from "../types"

/**
 * Limites do plano do Agente Garimpeiro (ZC-50): seis features por período (empresas e execuções por dia, semana e
 * mês). Qualquer uma igual a 0 deixa o recurso indisponível; feature não declarada não limita. O cliente garimpado
 * também conta em "Clientes cadastrados".
 */

export const PLAN_UNAVAILABLE_REASON = "O Agente Garimpeiro não está disponível no plano da empresa"
/** Falha ao ler o plano: recusa conservadora (falha fechada), sem detalhe interno. */
export const PLAN_CHECK_FAILED_REASON = "Não foi possível conferir os limites do plano agora; a execução foi recusada e tenta de novo no próximo ciclo"

export async function garimpeiroPlanAvailability(companyId: string, now = new Date()): Promise<GarimpeiroAvailabilityDto> {
    const ctx = await getCompanyPlanContext(companyId, now)
    const zero = GARIMPEIRO_PLAN_FEATURE_IDS.some((feature) => planLimitOf(ctx.resolved.plano, feature) === 0)
    return zero ? { available: false, reason: PLAN_UNAVAILABLE_REASON } : { available: true, reason: null }
}

/**
 * Checagem inicial do turno (sem consumir): recurso disponível, nenhum dos seis limites em 100% e vaga em "Clientes
 * cadastrados". Devolve o motivo da recusa (pt-BR) ou `null`. Leitura que falha recusa (sem gastar busca).
 */
export async function planRefusal(companyId: string, now = new Date()): Promise<string | null> {
    try {
        const availability = await garimpeiroPlanAvailability(companyId, now)
        if (!availability.available) return availability.reason
        await assertQuotaAvailable(companyId, GARIMPEIRO_PLAN_FEATURE_IDS.map((feature) => ({ feature, n: 1 })), { now })
        await assertCanAdd(companyId, "clientes", 1, { now })
        return null
    } catch (error) {
        if (error instanceof PlanLimitError) return error.message
        loggerFor({ companyId, module: "garimpeiro" }).error({ err: error }, "[garimpeiro] Falha ao conferir os limites do plano")
        return PLAN_CHECK_FAILED_REASON
    }
}

/** Conta a execução nas três janelas (todas ou nenhuma). */
export const consumeRunQuota = (companyId: string, now = new Date()): Promise<QuotaReservation> =>
    consumeQuota(companyId, GARIMPEIRO_RUN_FEATURES.map((feature) => ({ feature, n: 1 })), { now })

/** Reserva uma empresa garimpada nas três janelas antes de criar o cliente; `releaseQuota` devolve se a criação falhar. */
export const reserveCompanyQuota = (companyId: string, now = new Date()): Promise<QuotaReservation> =>
    consumeQuota(companyId, GARIMPEIRO_COMPANY_FEATURES.map((feature) => ({ feature, n: 1 })), { now })

export { releaseQuota }
