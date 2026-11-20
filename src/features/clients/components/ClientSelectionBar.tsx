"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileSpreadsheet, Megaphone } from "lucide-react"
import { BulkActionBar } from "@/components/bulk/BulkActionBar"
import { Button } from "@/components/zaturno/button"
import { AUDIENCE_LIST_MAX } from "@/features/campaigns/constants"
import type { LeadSelectionState } from "@/features/funnel/hooks/useLeadSelection"
import type { ClientExportFormat } from "../schemas"

interface ClientSelectionBarProps {
    selection: LeadSelectionState
    /** Clientes do filtro (para "Selecionar todos os N do filtro"). */
    total: number
    /** Clientes já carregados na lista (a caixa do cabeçalho marca estes). */
    loadedIds: readonly string[]
    pending: boolean
    onExport: (formato: ClientExportFormat) => void
}

const number = (value: number) => value.toLocaleString("pt-BR")
const LABEL = { singular: "cliente selecionado", plural: "clientes selecionados" }

/** Barra fixa da seleção na lista de clientes (GO-DEV-873): exportar os marcados ou todos os do filtro. */
export function ClientSelectionBar({ selection, total, loadedIds, pending, onExport }: ClientSelectionBarProps) {
    const count = selection.count(total)
    const mode = selection.allFilter ? "all" : total > loadedIds.length && selection.stateOf(loadedIds) === true ? "offer" : null
    const extra = mode ? (
        <AnimatePresence mode="wait" initial={false}>
            <motion.span key={mode} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="inline-flex">
                {mode === "all" ? (
                    <span className="text-xs opacity-80">Todos os clientes do filtro</span>
                ) : (
                    <button type="button" onClick={selection.selectAllFilter} className="text-xs font-semibold underline underline-offset-2 hover:opacity-80">
                        Selecionar todos os {number(total)} do filtro
                    </button>
                )}
            </motion.span>
        </AnimatePresence>
    ) : null
    return (
        <BulkActionBar count={count} label={LABEL} ariaLabel="Clientes selecionados" onClear={selection.clear} extra={extra} clearDisabled={pending}>
            <Button size="sm" disabled={pending} onClick={() => onExport("completa")}>
                <FileSpreadsheet className="h-4 w-4" aria-hidden /> Planilha completa
            </Button>
            <Button size="sm" disabled={pending || count > AUDIENCE_LIST_MAX} title={count > AUDIENCE_LIST_MAX ? `A lista para campanha aceita até ${number(AUDIENCE_LIST_MAX)} clientes` : undefined} onClick={() => onExport("campanha")}>
                <Megaphone className="h-4 w-4" aria-hidden /> Lista para campanha
            </Button>
        </BulkActionBar>
    )
}
