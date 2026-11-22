import type { PlanDto } from "@/features/plans/types"
import type { CompanyPlanState, ResolvedCompanyPlan } from "../types"
import { billingWindow } from "./cycle"

/**
 * Plano em vigor de uma empresa (ZC-12). Módulo PURO: recebe o que está gravado e a lista de planos e devolve o plano
 * que vale agora, mais a correção a gravar quando algo venceu ou mudou sem passar pela gravação dos planos.
 *
 * - Sem estado (empresa anterior à ZC-12): segue o padrão a partir de agora.
 * - Seguindo o padrão, mas o padrão mudou: entra no padrão novo com ciclo novo.
 * - Plano escolhido desativado/excluído: vale até o fim da vigência (pelo retrato) e depois volta ao padrão, com ciclo
 *   novo começando no fim da vigência. Reativado antes disso, o aviso some.
 */
export function followDefault(defaultPlan: PlanDto | null, desde: Date): CompanyPlanState {
    return { escolhidoId: null, cobranca: "mensal", vigenteId: defaultPlan?.id ?? null, desde, descontinuado: null }
}

function resolved(state: CompanyPlanState, plano: PlanDto | null, correction: CompanyPlanState | null): ResolvedCompanyPlan {
    return {
        plano,
        escolhidoId: state.escolhidoId,
        cobranca: state.cobranca,
        desde: state.desde,
        descontinuadoAte: state.descontinuado?.ate ?? null,
        correction,
    }
}

export function resolveCompanyPlan(state: CompanyPlanState | null, planos: readonly PlanDto[], now: Date): ResolvedCompanyPlan {
    const defaultPlan = planos.find((plan) => plan.padrao && plan.ativo) ?? null
    if (!state || !state.desde) {
        const next = followDefault(defaultPlan, now)
        return resolved(next, defaultPlan, next)
    }

    if (state.escolhidoId === null) {
        if (state.vigenteId !== (defaultPlan?.id ?? null)) {
            const next = followDefault(defaultPlan, now)
            return resolved(next, defaultPlan, next)
        }
        return resolved(state, defaultPlan, null)
    }

    const current = planos.find((plan) => plan.id === state.vigenteId) ?? null
    if (current?.ativo) {
        if (!state.descontinuado) return resolved(state, current, null)
        const next = { ...state, descontinuado: null }
        return resolved(next, current, next)
    }

    const descontinuado = state.descontinuado ?? (current ? { plano: current, ate: billingWindow(state.desde, state.cobranca, now).fim } : null)
    if (descontinuado && now.getTime() < descontinuado.ate.getTime()) {
        const next = state.descontinuado ? state : { ...state, descontinuado }
        return resolved(next, descontinuado.plano, state.descontinuado ? null : next)
    }
    const next = followDefault(defaultPlan, descontinuado?.ate ?? now)
    return resolved(next, defaultPlan, next)
}

/** Limite de uma feature no plano: número, `null` ("Ilimitado") ou `undefined` (não declarada = sem limite). */
export function planLimitOf(plan: Pick<PlanDto, "beneficios"> | null, feature: string): number | null | undefined {
    const benefit = plan?.beneficios.find((item) => item.feature === feature)
    return benefit ? benefit.valor : undefined
}
