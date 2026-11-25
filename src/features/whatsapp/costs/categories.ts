import { DEFAULT_SERVICE_FREE_TIER, KNOWN_PRICING_CATEGORIES, SERVICE_FREE_TIER_ITEM, toMicros } from "./constants"

/**
 * Tabela de preços com histórico (ZC-45). Módulo PURO: o preço de um item numa data é a entrada mais recente com
 * `vigenteDesde` ≤ data (empate: a criada por último). Nunca há sobrescrita: o passado continua fiel ao preço da época.
 */

export interface PricingEntryLike {
    item: string
    valor: number | null
    vigenteDesde: Date | string
    createdAt: Date | string
}

const time = (value: Date | string) => new Date(value).getTime()

/** Entradas de um item, da mais nova para a mais antiga (vigência, depois criação). */
export function entriesOf<T extends PricingEntryLike>(entries: readonly T[], item: string): T[] {
    return entries
        .filter((entry) => entry.item === item)
        .sort((a, b) => time(b.vigenteDesde) - time(a.vigenteDesde) || time(b.createdAt) - time(a.createdAt))
}

/** Entrada que vale na data (`null` = nenhuma vigência começou ainda). */
export function entryAt<T extends PricingEntryLike>(entries: readonly T[], item: string, date: Date): T | null {
    return entriesOf(entries, item).find((entry) => time(entry.vigenteDesde) <= date.getTime()) ?? null
}

/** Preço em micro-reais na data; `null` = sem preço definido (vazio ou sem nenhuma entrada). `0` é válido. */
export function priceAt(entries: readonly PricingEntryLike[], item: string, date: Date): number | null {
    const entry = entryAt(entries, item, date)
    return entry && entry.valor !== null ? toMicros(entry.valor) : null
}

/** Franquia grátis mensal de serviço por número na data (padrão 1.000 sem entrada). */
export function freeTierAt(entries: readonly PricingEntryLike[], date: Date): number {
    const entry = entryAt(entries, SERVICE_FREE_TIER_ITEM, date)
    return entry && entry.valor !== null ? Math.max(0, Math.floor(entry.valor)) : DEFAULT_SERVICE_FREE_TIER
}

/** Categorias da tabela: as conhecidas, na ordem, e as desconhecidas vistas (em ordem alfabética), sem repetir. */
export function pricingCategories(seen: readonly string[]): string[] {
    const known = KNOWN_PRICING_CATEGORIES as readonly string[]
    const extra = [...new Set(seen.map((value) => value.toUpperCase()))].filter((value) => value && !known.includes(value) && value !== SERVICE_FREE_TIER_ITEM.toUpperCase()).sort()
    return [...known, ...extra]
}
