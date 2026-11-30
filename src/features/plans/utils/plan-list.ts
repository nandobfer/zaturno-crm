import type { PlanInput } from "../schemas"
import type { PlanDto } from "../types"
import { formatMonthlyPrice, formatPlanPriceShort, isFreePlan } from "./format-price"

/** Lista de planos: inserir e reordenar são do módulo `/planos` da biblioteca (`upsertPlan`, `reorderPlans`; ZC-76). */
export { reorderPlans, upsertPlan } from "@nandobfer/integracoes/planos"

/** Plano novo do formulário (id gerado no navegador; o servidor só confere que não repete). */
export function emptyPlan(id: string): PlanInput {
    return {
        id,
        nome: "",
        publico: "",
        precoMensal: 0,
        precoAnualMensal: 0,
        precoAnualTotal: 0,
        beneficios: [{ rotulo: "", feature: "usuarios", valor: 1 }],
        destaque: false,
        padrao: false,
        ativo: true,
    }
}

/** Segunda linha da linha do plano: preços e número de benefícios. */
export function planSummary(plan: PlanDto): string {
    const price = isFreePlan(plan) ? "Grátis" : `${formatMonthlyPrice(plan)} · ${formatPlanPriceShort(plan.precoAnualTotal)}/ano`
    return `${price} · ${plan.beneficios.length} ${plan.beneficios.length === 1 ? "benefício" : "benefícios"}`
}
