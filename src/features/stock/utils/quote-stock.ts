import type { QuoteStockFlag } from "../constants"
import type { ProductStockRow, StockBranchRef, StockCell } from "../types"
import { formatStockQuantity, hasStock } from "./stock-status"

/**
 * Estoque de um item da cotação (issue #116, seção 4) — módulo PURO. Olha a filial do cliente:
 * disponível 0 = "Sem estoque"; quantidade acima do disponível = "Insuficiente". O aviso não bloqueia
 * (encomenda ou venda de outra filial) e lista as outras filiais com saldo.
 */

export interface QuoteItemStock {
    /** Saldo na filial do cliente (`null` = cliente sem filial ou sem saldo informado). */
    cell: StockCell | null
    flag: QuoteStockFlag | null
    /** "Disponível em outras filiais: {filial} ({n}), …" ou `null`. */
    outrasFiliais: string | null
}

export function otherBranchesText(row: ProductStockRow | undefined, filiais: readonly StockBranchRef[], exceptId: string | null): string | null {
    if (!row) return null
    const names = new Map(filiais.map((filial) => [filial.id, filial.nome]))
    const parts = row.saldos.filter((cell) => cell.filialId !== exceptId && hasStock(cell)).map((cell) => `${names.get(cell.filialId) ?? "Filial"} (${formatStockQuantity(cell.disponivel ?? 0)})`)
    return parts.length ? `Disponível em outras filiais: ${parts.join(", ")}` : null
}

export function quoteItemStock(quantidade: number, row: ProductStockRow | undefined, filiais: readonly StockBranchRef[], clienteFilialId: string | null): QuoteItemStock {
    const cell = (clienteFilialId && row?.saldos.find((item) => item.filialId === clienteFilialId)) || null
    let flag: QuoteStockFlag | null = null
    if (cell && cell.disponivel !== null) {
        if (cell.disponivel <= 0) flag = "sem_estoque"
        else if (quantidade > cell.disponivel) flag = "insuficiente"
    }
    return { cell, flag, outrasFiliais: flag ? otherBranchesText(row, filiais, clienteFilialId) : null }
}
