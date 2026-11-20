import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { STALE_HOURS, type StockStatus } from "../constants"
import type { StockCell } from "../types"

/**
 * Situação do saldo (issue #116, seção 2) — módulo PURO:
 * - Sem saldo da fonte na filial: Sem informação;
 * - Disponível 0: Sem estoque;
 * - Disponível > 0 e ≤ Estoque mínimo: Estoque baixo (sem mínimo informado não há "baixo");
 * - acima do mínimo: Disponível.
 * Desatualizado (mais de 24 h sem atualização) vale junto com a situação.
 */

export interface StockBalanceInput {
    disponivel: number
    estoqueMinimo?: number | null
    atualizadoEm: Date | string
}

export function stockStatus(balance: StockBalanceInput | null | undefined, now: Date = new Date()): { situacao: StockStatus; desatualizado: boolean } {
    if (!balance) return { situacao: "sem_informacao", desatualizado: false }
    const atualizadoEm = new Date(balance.atualizadoEm).getTime()
    const desatualizado = now.getTime() - atualizadoEm > STALE_HOURS * 3_600_000
    if (balance.disponivel <= 0) return { situacao: "sem_estoque", desatualizado }
    const minimo = balance.estoqueMinimo
    if (minimo !== null && minimo !== undefined && balance.disponivel <= minimo) return { situacao: "baixo", desatualizado }
    return { situacao: "disponivel", desatualizado }
}

/** Célula vazia da filial sem saldo. */
export function emptyStockCell(filialId: string): StockCell {
    return { filialId, disponivel: null, reservado: null, emTransito: null, previsaoChegada: null, estoqueMinimo: null, atualizadoEm: null, situacao: "sem_informacao", desatualizado: false }
}

const quantity = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 })

export function formatStockQuantity(value: number): string {
    return quantity.format(value)
}

/** "Atualizado em dd/mm/aaaa hh:mm". */
export function formatStockUpdated(atualizadoEm: string | Date): string {
    return `Atualizado em ${format(new Date(atualizadoEm), "dd/MM/yyyy HH:mm", { locale: ptBR })}`
}

/** "+{n} chegando em {dd/mm}" (sem previsão: "+{n} em trânsito"). `null` quando não há nada em trânsito. */
export function formatInTransit(emTransito: number | null | undefined, previsaoChegada: string | null | undefined): string | null {
    if (!emTransito || emTransito <= 0) return null
    const n = formatStockQuantity(emTransito)
    if (!previsaoChegada) return `+${n} em trânsito`
    const [, month, day] = previsaoChegada.split("-")
    return `+${n} chegando em ${day}/${month}`
}

/** O que tem saldo positivo (Disponível ou Estoque baixo). */
export function hasStock(cell: Pick<StockCell, "disponivel"> | undefined): boolean {
    return Boolean(cell && cell.disponivel !== null && cell.disponivel > 0)
}
