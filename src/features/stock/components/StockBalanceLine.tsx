import { cn } from "@/lib/utils"
import type { StockCell } from "../types"
import { formatInTransit, formatStockUpdated } from "../utils/stock-status"

/** Abaixo do saldo: "Atualizado em dd/mm/aaaa hh:mm" e, com Em trânsito, "+{n} chegando em {dd/mm}". */
export function StockBalanceLine({ cell, className }: { cell: StockCell; className?: string }) {
    if (!cell.atualizadoEm) return null
    const transit = formatInTransit(cell.emTransito, cell.previsaoChegada)
    return (
        <span className={cn("flex flex-wrap gap-x-2 text-[11px] text-muted-foreground", className)}>
            <span>{formatStockUpdated(cell.atualizadoEm)}</span>
            {transit && <span className="text-information">{transit}</span>}
        </span>
    )
}
