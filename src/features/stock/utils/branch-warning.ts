import type { StockStatus } from "../constants"
import type { ProductStockRow } from "../types"
import { hasStock } from "./stock-status"

/**
 * Aviso de estoque nas filiais escolhidas de uma oferta ou campanha (issue #116, seção 5) — PURO.
 * O produto ganha o selo da pior situação entre as filiais escolhidas (Sem estoque > Estoque baixo)
 * e, com alguma filial sem estoque, o aviso "{produto} está sem estoque em {n} das filiais
 * escolhidas.". Sem informação não gera aviso. O aviso não bloqueia.
 */

export interface BranchStockWarning {
    selo: Extract<StockStatus, "sem_estoque" | "baixo">
    mensagem: string | null
}

const chosen = (row: ProductStockRow, filialIds: readonly string[] | null) => (filialIds ? row.saldos.filter((cell) => filialIds.includes(cell.filialId)) : row.saldos)

/** `filialIds` `null` = todas as filiais da empresa. */
export function branchStockWarning(row: ProductStockRow | undefined, filialIds: readonly string[] | null): BranchStockWarning | null {
    if (!row) return null
    const cells = chosen(row, filialIds)
    const semEstoque = cells.filter((cell) => cell.situacao === "sem_estoque").length
    if (semEstoque > 0) return { selo: "sem_estoque", mensagem: `${row.nome} está sem estoque em ${semEstoque} das filiais escolhidas.` }
    if (cells.some((cell) => cell.situacao === "baixo")) return { selo: "baixo", mensagem: null }
    return null
}

/** Filtro "Com estoque": disponível maior que zero em ao menos uma das filiais. */
export function hasStockInBranches(row: ProductStockRow | undefined, filialIds: readonly string[] | null): boolean {
    return Boolean(row && chosen(row, filialIds).some(hasStock))
}

/** Disponível somado nas filiais (Cobertura do estoque). */
export function availableInBranches(row: ProductStockRow | undefined, filialIds: readonly string[] | null): number {
    if (!row) return 0
    return chosen(row, filialIds).reduce((sum, cell) => sum + Math.max(cell.disponivel ?? 0, 0), 0)
}
