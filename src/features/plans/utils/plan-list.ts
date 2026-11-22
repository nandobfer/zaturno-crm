import type { PlanInput } from "../schemas"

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

/** Grava o plano na lista (substitui pelo id ou acrescenta no fim). Com selo ou padrão, eles saem dos demais. */
export function upsertPlan(list: readonly PlanInput[], plan: PlanInput): PlanInput[] {
    const exists = list.some((item) => item.id === plan.id)
    const next = exists ? list.map((item) => (item.id === plan.id ? plan : item)) : [...list, plan]
    return next.map((item) =>
        item.id === plan.id ? item : { ...item, destaque: plan.destaque ? false : item.destaque, padrao: plan.padrao ? false : item.padrao },
    )
}

/** Reordena pela lista de ids vinda do arrastar. */
export function reorderPlans(list: readonly PlanInput[], ids: readonly string[]): PlanInput[] {
    const byId = new Map(list.map((item) => [item.id, item]))
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
}
