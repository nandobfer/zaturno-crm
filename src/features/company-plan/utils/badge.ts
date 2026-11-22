import type { PlanDto } from "@/features/plans/types"
import type { CompanyPlanBadgeDto } from "../types"
import { resolveCompanyPlan } from "./resolve"
import { toCompanyPlanState } from "./state"

/**
 * Selo do plano no cartão do hub (ZC-12). Módulo PURO e só de leitura: resolve o plano que vale agora sem gravar a
 * correção (ela é gravada ao entrar no CRM, por `getCompanyPlanContext`). Sem plano nenhum = `null` (sem selo).
 */
export function companyPlanBadge(rawPlano: unknown, planos: readonly PlanDto[], now: Date = new Date()): CompanyPlanBadgeDto | null {
    const resolved = resolveCompanyPlan(toCompanyPlanState(rawPlano), planos, now)
    if (!resolved.plano) return null
    return { id: resolved.plano.id, nome: resolved.plano.nome, descontinuadoAte: resolved.descontinuadoAte?.toISOString() ?? null }
}
