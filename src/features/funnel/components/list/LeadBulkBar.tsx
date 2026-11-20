"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ArrowRightLeft, Download, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import { BulkAssignBar } from "../BulkAssignBar"

export interface BulkPermissions {
    assign: boolean
    move: boolean
    markLost: boolean
    export: boolean
}

interface LeadBulkBarProps {
    count: number
    /** Leads do filtro (para "Selecionar todos os N do filtro"). */
    total: number
    /** A página inteira está marcada e há mais leads no filtro. */
    canSelectAll: boolean
    allFilter: boolean
    members: CompanyMemberOption[]
    permissions: BulkPermissions
    pending: boolean
    onSelectAll: () => void
    onClear: () => void
    onAssign: (responsavelId: string, nome: string | null) => void
    onMove: () => void
    onMarkLost: () => void
    onExport: () => void
}

const number = (value: number) => value.toLocaleString("pt-BR")

/** Barra de lote da visão Lista: só as ações que a pessoa tem (Atribuir, Mover de etapa, Marcar como perdido, Exportar). */
export function LeadBulkBar({ count, total, canSelectAll, allFilter, members, permissions, pending, onSelectAll, onClear, onAssign, onMove, onMarkLost, onExport }: LeadBulkBarProps) {
    const mode = allFilter ? "all" : canSelectAll ? "offer" : null
    const extra = mode ? (
        <AnimatePresence mode="wait" initial={false}>
            <motion.span key={mode} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="inline-flex">
                {mode === "all" ? (
                    <span className="text-xs opacity-80">Todos os leads do filtro</span>
                ) : (
                    <button type="button" onClick={onSelectAll} className="text-xs font-semibold underline underline-offset-2 hover:opacity-80">
                        Selecionar todos os {number(total)} do filtro
                    </button>
                )}
            </motion.span>
        </AnimatePresence>
    ) : null
    return (
        <BulkAssignBar count={count} members={members} onApply={onAssign} onClear={onClear} canAssign={permissions.assign} extra={extra} disabled={pending}>
            {permissions.move && (
                <Button size="sm" variant="secondary" disabled={pending} onClick={onMove}>
                    <ArrowRightLeft aria-hidden /> Mover de etapa
                </Button>
            )}
            {permissions.markLost && (
                <Button size="sm" variant="secondary" disabled={pending} onClick={onMarkLost}>
                    <XCircle aria-hidden /> Marcar como perdido
                </Button>
            )}
            {permissions.export && (
                <Button size="sm" variant="secondary" disabled={pending} onClick={onExport}>
                    <Download aria-hidden /> Exportar
                </Button>
            )}
        </BulkAssignBar>
    )
}
