import { freeTierAt, priceAt, pricingCategories, type PricingEntryLike } from "./categories"
import { COST_ROW_FREE, COST_ROW_NO_PRICE, COST_ROW_PENDING, COST_ROW_UNKNOWN, SEND_ORIGINS, normalizeCategory, type SendOrigin } from "./constants"

/**
 * Custo estimado do WhatsApp (ZC-45). Módulo PURO, em micro-reais inteiros. Recebe os envios já agrupados (origem,
 * número, dia de Brasília, cobrança) e aplica os preços da integração na data de cada envio:
 *
 * 1. Com cobrança informada pela Meta: não cobrável → "Gratuitas" (R$ 0); cobrável → preço da categoria no dia;
 *    categoria sem preço → "Sem preço" (conta em "Totais parciais").
 * 2. Sem cobrança informada (só entregues/lidas) → "Categoria não informada": template usa o preço da categoria do
 *    template; texto livre é serviço e usa a franquia grátis do número no mês do calendário (R5) antes de cobrar. O
 *    que cabe na franquia fica "A confirmar pela Meta" (ZC-62): R$ 0, mas não conta como gratuita até o `pricing` chegar.
 * Falhas e reações nunca chegam aqui (filtradas na consulta).
 */

export interface SentGroup {
    origem: SendOrigin
    whatsappNumberId: string
    phoneNumberId: string
    template: boolean
    templateCategoria: string | null
    /** A Meta já informou a cobrança (`pricing`). */
    registrada: boolean
    categoria: string | null
    cobravel: boolean | null
    /** Status entregue ou lida. */
    entregue: boolean
    /** Dia de Brasília (aaaa-mm-dd). */
    dia: string
    total: number
}

export interface EstimateContext {
    entries: readonly PricingEntryLike[]
    /**
     * Mensagens de serviço do número (todas as empresas) já contadas na franquia no mês do `dia`, antes dele.
     * Sem a informação, 0.
     */
    serviceUsedBefore?: (phoneNumberId: string, dia: string) => number
}

export interface CostRow {
    chave: string
    mensagens: number
    micros: number
}

export interface OriginRow {
    origem: SendOrigin
    /** Mensagens cobráveis (inclui as sem preço). */
    mensagens: number
    gratuitas: number
    /** Texto livre na franquia ainda sem a cobrança informada pela Meta. */
    aConfirmar: number
    micros: number
}

export interface CostEstimate {
    totalMicros: number
    cobraveis: number
    gratuitas: number
    /** Texto livre na franquia ainda sem a cobrança informada pela Meta (R$ 0, não comprovadamente gratuito). */
    aConfirmar: number
    /** Cobráveis sem preço definido: o total é parcial. */
    semPreco: number
    porOrigem: OriginRow[]
    porCategoria: CostRow[]
    /** Custo estimado por número (`whatsappNumberId` → micro-reais). */
    porNumero: Record<string, number>
}

/** Início do dia de Brasília (`aaaa-mm-dd`) como instante. */
export const brDayStart = (dia: string) => new Date(`${dia}T03:00:00.000Z`)

/** Dia de Brasília (`aaaa-mm-dd`) de um instante. */
export function brDay(date: Date): string {
    return new Date(date.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
}

export function emptyEstimate(): CostEstimate {
    return { totalMicros: 0, cobraveis: 0, gratuitas: 0, aConfirmar: 0, semPreco: 0, porOrigem: SEND_ORIGINS.map((origem) => ({ origem, mensagens: 0, gratuitas: 0, aConfirmar: 0, micros: 0 })), porCategoria: [], porNumero: {} }
}

export function estimateCost(groups: readonly SentGroup[], context: EstimateContext): CostEstimate {
    const rows = new Map<string, CostRow>()
    const origins = new Map<SendOrigin, OriginRow>(SEND_ORIGINS.map((origem) => [origem, { origem, mensagens: 0, gratuitas: 0, aConfirmar: 0, micros: 0 }]))
    const porNumero: Record<string, number> = {}
    const usedToday = new Map<string, number>()
    const result = { totalMicros: 0, cobraveis: 0, gratuitas: 0, aConfirmar: 0, semPreco: 0 }

    const addRow = (chave: string, mensagens: number, micros: number) => {
        const row = rows.get(chave) ?? { chave, mensagens: 0, micros: 0 }
        row.mensagens += mensagens
        row.micros += micros
        rows.set(chave, row)
    }
    const addFree = (group: SentGroup, n: number) => {
        if (n <= 0) return
        addRow(COST_ROW_FREE, n, 0)
        origins.get(group.origem)!.gratuitas += n
        result.gratuitas += n
    }
    const addPending = (group: SentGroup, n: number) => {
        if (n <= 0) return
        addRow(COST_ROW_PENDING, n, 0)
        origins.get(group.origem)!.aConfirmar += n
        result.aConfirmar += n
    }
    const addBillable = (group: SentGroup, n: number, chave: string, unit: number | null) => {
        if (n <= 0) return
        const micros = unit === null ? 0 : unit * n
        addRow(unit === null && chave !== COST_ROW_UNKNOWN ? COST_ROW_NO_PRICE : chave, n, micros)
        const origin = origins.get(group.origem)!
        origin.mensagens += n
        origin.micros += micros
        porNumero[group.whatsappNumberId] = (porNumero[group.whatsappNumberId] ?? 0) + micros
        result.cobraveis += n
        result.totalMicros += micros
        if (unit === null) result.semPreco += n
    }

    // Ordem estável por dia: a franquia é consumida na ordem dos envios.
    const ordered = [...groups].sort((a, b) => a.dia.localeCompare(b.dia))
    for (const group of ordered) {
        if (group.total <= 0) continue
        const date = brDayStart(group.dia)
        if (group.registrada) {
            if (!group.cobravel) {
                addFree(group, group.total)
                continue
            }
            const categoria = normalizeCategory(group.categoria)
            if (categoria) {
                addBillable(group, group.total, categoria, priceAt(context.entries, categoria, date))
            } else {
                const fallback = group.template ? normalizeCategory(group.templateCategoria) : "SERVICE"
                addBillable(group, group.total, COST_ROW_UNKNOWN, fallback ? priceAt(context.entries, fallback, date) : null)
            }
            continue
        }
        if (!group.entregue) continue
        if (group.template) {
            const fallback = normalizeCategory(group.templateCategoria)
            addBillable(group, group.total, COST_ROW_UNKNOWN, fallback ? priceAt(context.entries, fallback, date) : null)
            continue
        }
        const key = `${group.phoneNumberId}:${group.dia}`
        const used = (context.serviceUsedBefore?.(group.phoneNumberId, group.dia) ?? 0) + (usedToday.get(key) ?? 0)
        const free = Math.min(group.total, Math.max(0, freeTierAt(context.entries, date) - used))
        usedToday.set(key, (usedToday.get(key) ?? 0) + group.total)
        addPending(group, free)
        addBillable(group, group.total - free, COST_ROW_UNKNOWN, priceAt(context.entries, "SERVICE", date))
    }

    const order = [...pricingCategories([...rows.keys()].filter((key) => ![COST_ROW_FREE, COST_ROW_NO_PRICE, COST_ROW_UNKNOWN, COST_ROW_PENDING].includes(key))), COST_ROW_UNKNOWN, COST_ROW_NO_PRICE, COST_ROW_PENDING, COST_ROW_FREE]
    return {
        ...result,
        porOrigem: [...origins.values()],
        porCategoria: order.flatMap((chave) => {
            const row = rows.get(chave)
            return row && row.mensagens > 0 ? [row] : []
        }),
        porNumero,
    }
}
