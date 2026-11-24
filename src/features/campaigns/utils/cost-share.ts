/**
 * Custo real da campanha (D-44). A Meta não separa custo por campanha: informa volume e custo por
 * número e categoria (`pricing_analytics`). O custo da campanha é o do número no período, rateado
 * pelo volume cobrável dela em cada categoria:
 *
 *   custo = Σ categorias (entregues cobráveis da campanha ÷ volume do número) × custo do número
 *
 * Número usado só pela campanha no período → o custo do período é o dela. Número compartilhado
 * (Assistente SIPAL) → custo médio por mensagem. Puro.
 */

export interface CostPoint {
    pricingCategory?: string
    volume: number
    cost: number
}

export interface CategoryShare {
    categoria: string
    entregues: number
    volumeNumero: number
    custoNumero: number
    custo: number
}

const round2 = (value: number) => Math.round(value * 100) / 100
const key = (category: string) => category.trim().toUpperCase()

export function shareCampaignCost(billableByCategory: Record<string, number>, points: readonly CostPoint[]): { custo: number; porCategoria: CategoryShare[] } {
    const totals = new Map<string, { volume: number; cost: number }>()
    for (const point of points) {
        if (!point.pricingCategory) continue
        const current = totals.get(key(point.pricingCategory)) ?? { volume: 0, cost: 0 }
        totals.set(key(point.pricingCategory), { volume: current.volume + (point.volume || 0), cost: current.cost + (point.cost || 0) })
    }
    const porCategoria: CategoryShare[] = []
    for (const [category, entregues] of Object.entries(billableByCategory)) {
        if (!entregues || entregues <= 0) continue
        const total = totals.get(key(category)) ?? { volume: 0, cost: 0 }
        // Volume da Meta ainda não consolidado (menor que o da campanha): a campanha leva o custo todo.
        const ratio = total.volume > 0 ? Math.min(1, entregues / total.volume) : 0
        porCategoria.push({ categoria: key(category), entregues, volumeNumero: total.volume, custoNumero: round2(total.cost), custo: round2(total.cost * ratio) })
    }
    porCategoria.sort((a, b) => b.custo - a.custo || a.categoria.localeCompare(b.categoria))
    return { custo: round2(porCategoria.reduce((sum, item) => sum + item.custo, 0)), porCategoria }
}
