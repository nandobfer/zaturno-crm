import type { PlanInput } from "../schemas"

/** Plano novo do formulário (id gerado no navegador; o servidor só confere que não repete). */
export function emptyPlan(id: string): PlanInput {
    return { id, nome: "", publico: "", preco: 0, periodo: "mensal", beneficios: [""], destaque: false, ativo: true }
}

/** Grava o plano na lista (substitui pelo id ou acrescenta no fim). Com selo, o selo sai dos demais. */
export function upsertPlan(list: readonly PlanInput[], plan: PlanInput): PlanInput[] {
    const exists = list.some((item) => item.id === plan.id)
    const next = exists ? list.map((item) => (item.id === plan.id ? plan : item)) : [...list, plan]
    return plan.destaque ? next.map((item) => (item.id === plan.id ? item : { ...item, destaque: false })) : next
}

/** Reordena pela lista de ids vinda do arrastar. */
export function reorderPlans(list: readonly PlanInput[], ids: readonly string[]): PlanInput[] {
    const byId = new Map(list.map((item) => [item.id, item]))
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
}
