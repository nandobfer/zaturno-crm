import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"

/**
 * Devolução ao Bolsão (issue #88): o cliente volta ao Bolsão depois de X dias sem contato nem compra,
 * com aviso Y dias antes. O "último contato" é o maior entre `Client.carteiraContatoEm` (contato do
 * vendedor, venda no CRM, tarefa concluída e a entrada na carteira atual) e `ultimaCompraEm` (ERP).
 * Nada de "dias restantes" é gravado: tudo sai da leitura. Funções puras.
 */

export interface ReturnSettings {
    ativa: boolean
    diasSemContato: number
    diasAviso: number
}

type DateLike = Date | string | null | undefined

const toDate = (value: DateLike) => (value ? new Date(value) : null)

/** Referência do contato: o mais recente entre o contato da carteira e a última compra. */
export function contactReference(carteiraContatoEm: DateLike, ultimaCompraEm: DateLike): Date | null {
    const a = toDate(carteiraContatoEm)
    const b = toDate(ultimaCompraEm)
    if (!a) return b
    if (!b) return a
    return a.getTime() >= b.getTime() ? a : b
}

/** Dia `yyyy-MM-dd` somado de `days` dias (negativo subtrai). */
export function addDays(day: string, days: number): string {
    const date = new Date(`${day}T12:00:00.000Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
}

/** Dias inteiros (no calendário de Brasília) entre o contato e hoje. */
export function daysWithoutContact(reference: Date, now: Date): number {
    const from = new Date(`${brasiliaDay(reference)}T12:00:00.000Z`).getTime()
    const to = new Date(`${brasiliaDay(now)}T12:00:00.000Z`).getTime()
    return Math.max(0, Math.round((to - from) / 86_400_000))
}

/** Dias até voltar ao Bolsão (0 = volta na próxima execução); `null` sem referência ou desligada. */
export function daysUntilReturn(reference: Date | null, settings: ReturnSettings, now: Date): number | null {
    if (!settings.ativa || !reference) return null
    return Math.max(0, settings.diasSemContato - daysWithoutContact(reference, now))
}

/** "Volta ao Bolsão em {n} dias": só dentro da janela de aviso. */
export function returnBadgeDays(reference: Date | null, settings: ReturnSettings, now: Date): number | null {
    const days = daysUntilReturn(reference, settings, now)
    return days !== null && days <= settings.diasAviso ? days : null
}

export function returnBadgeLabel(days: number): string {
    if (days <= 0) return "Volta ao Bolsão hoje"
    return days === 1 ? "Volta ao Bolsão em 1 dia" : `Volta ao Bolsão em ${days} dias`
}

/**
 * Corte: a referência é anterior ao início do dia (`hoje − dias + 1`) ⟺ `daysWithoutContact ≥ dias`.
 */
export function cutoffFor(days: number, now: Date): Date {
    return brasiliaDayStart(addDays(brasiliaDay(now), -days + 1))
}

/** Filtro Mongo: referência do contato (contato da carteira e compra) anterior ao corte. */
export function contactBeforeFilter(cutoff: Date): Record<string, unknown> {
    return { carteiraContatoEm: { $ne: null, $lt: cutoff }, $or: [{ ultimaCompraEm: null }, { ultimaCompraEm: { $lt: cutoff } }] }
}

/** Clientes na janela de aviso (ou além): `daysWithoutContact ≥ X − Y`. */
export function warningFilter(settings: ReturnSettings, now: Date): Record<string, unknown> | null {
    if (!settings.ativa) return null
    return contactBeforeFilter(cutoffFor(settings.diasSemContato - settings.diasAviso, now))
}

/** Clientes que voltam ao Bolsão: `daysWithoutContact ≥ X`. */
export function returnFilter(settings: ReturnSettings, now: Date): Record<string, unknown> | null {
    if (!settings.ativa) return null
    return contactBeforeFilter(cutoffFor(settings.diasSemContato, now))
}

export function returnWarningText(cliente: string, dias: number): string {
    return `${cliente} volta ao Bolsão em ${dias} ${dias === 1 ? "dia" : "dias"} sem contato`
}
