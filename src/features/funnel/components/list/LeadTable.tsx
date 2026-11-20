"use client"

import { useMemo, useRef } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { SelectionCheckbox } from "@/components/crm/selection-checkbox"
import { cn } from "@/lib/utils"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import type { LeadSelectionState } from "../../hooks/useLeadSelection"
import type { LeadRowDto } from "../../types"
import { columnLabel } from "../../utils/lead-table-columns"
import { isCustomColumn, isSortableColumn, type TableColumnKey, type TableSort } from "../../utils/lead-table"
import { LeadChatButton, LeadMoreActions } from "../LeadBadges"
import { LeadTableCell } from "./LeadTableCell"

const VIRTUALIZE_ABOVE = 50
const ROW_HEIGHT = 64

/** Larguras fixas (px) de cada coluna; campos personalizados usam 160. */
const WIDTH: Partial<Record<TableColumnKey, number>> = {
    cliente: 300,
    etapa: 130,
    responsavel: 170,
    filial: 160,
    interesse: 120,
    cotacao: 160,
    ultimaMovimentacao: 160,
    diasParado: 110,
    campanha: 200,
    ultimaMensagem: 150,
    janela: 120,
    cotacaoNaoFechada: 220,
}
const widthOf = (key: TableColumnKey) => (isCustomColumn(key) ? 160 : (WIDTH[key] ?? 140))
const SELECT_WIDTH = 44
const ACTIONS_WIDTH = 84

export interface LeadRowActions {
    canMarkLost: boolean
    onOpen: (row: LeadRowDto) => void
    onOpenChat: (row: LeadRowDto) => void
    onMarkLost: (row: LeadRowDto) => void
}

interface LeadTableProps {
    rows: LeadRowDto[]
    columns: TableColumnKey[]
    fields: readonly CustomFieldDto[]
    sort: TableSort | null
    onSort: (column: TableColumnKey) => void
    /** Sem seleção quando a pessoa não tem nenhuma ação em lote. */
    selection: LeadSelectionState | null
    actions: LeadRowActions
}

/**
 * Tabela da visão Lista (padrão `TaskTable` do Opex): cabeçalho fixo ao rolar, ordenação pelo
 * cabeçalho (seta indica a direção), caixa de seleção por linha e no cabeçalho (página), linhas
 * animadas ao entrar, sair e reordenar; acima de 50 linhas, virtualizada (TanStack Virtual).
 * Clicar na linha abre a ficha do lead.
 */
export function LeadTable({ rows, columns, fields, sort, onSort, selection, actions }: LeadTableProps) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const orderedIds = useMemo(() => rows.map((row) => row.id), [rows])
    const virtualize = rows.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: virtualize ? rows.length : 0, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_HEIGHT, overscan: 8 })
    const items = virtualizer.getVirtualItems()
    const padTop = virtualize && items.length ? items[0]!.start : 0
    const padBottom = virtualize && items.length ? virtualizer.getTotalSize() - items[items.length - 1]!.end : 0
    const headerState = selection?.stateOf(orderedIds) ?? false
    const minWidth = (selection ? SELECT_WIDTH : 0) + columns.reduce((sum, key) => sum + widthOf(key), 0) + ACTIONS_WIDTH
    const colSpan = columns.length + (selection ? 2 : 1)

    const row = (lead: LeadRowDto) => {
        const selected = selection?.isSelected(lead.id) ?? false
        return (
            <motion.tr
                key={lead.id}
                layout={virtualize || reduceMotion ? false : "position"}
                initial={virtualize || reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                style={{ height: ROW_HEIGHT }}
                onClick={() => actions.onOpen(lead)}
                onKeyDown={(event) => event.key === "Enter" && actions.onOpen(lead)}
                tabIndex={0}
                aria-label={lead.semCliente ? `Abrir lead sem cliente ${lead.razaoSocial}` : `Abrir ficha de ${lead.razaoSocial}`}
                aria-selected={selection ? selected : undefined}
                data-testid={`lead-row-${lead.id}`}
                className={cn(
                    "cursor-pointer border-b transition-colors focus:outline-none",
                    selected ? "bg-primary/10 hover:bg-primary/15" : "hover:bg-muted/50 focus:bg-muted/50",
                    !lead.responsavelId && "shadow-[inset_3px_0_0_var(--color-amber-500)]",
                )}
            >
                {selection && (
                    <td className="px-3" onClick={(event) => event.stopPropagation()}>
                        <SelectionCheckbox checked={selected} onToggle={(event) => selection.toggle(lead.id, { shift: event.shiftKey, ordered: orderedIds })} label={`Selecionar ${lead.razaoSocial}`} />
                    </td>
                )}
                {columns.map((key) => (
                    <td key={key} className="max-w-0 px-3 py-2 align-middle">
                        <LeadTableCell row={lead} column={key} fields={fields} />
                    </td>
                ))}
                <td className="px-3">
                    <span className="flex items-center justify-end gap-1.5">
                        <LeadMoreActions etapa={lead.etapa} canMarkLost={actions.canMarkLost} onMarkLost={() => actions.onMarkLost(lead)} />
                        <LeadChatButton conversationId={lead.conversationId} onOpenChat={() => actions.onOpenChat(lead)} />
                    </span>
                </td>
            </motion.tr>
        )
    }

    return (
        <div ref={scrollRef} className="max-h-[calc(100vh-280px)] min-h-[240px] overflow-auto rounded-md border bg-card" data-testid="lead-table">
            <table className="w-full table-fixed text-sm" style={{ minWidth }}>
                <colgroup>
                    {selection && <col style={{ width: SELECT_WIDTH }} />}
                    {columns.map((key) => (
                        <col key={key} style={{ width: widthOf(key) }} />
                    ))}
                    <col style={{ width: ACTIONS_WIDTH }} />
                </colgroup>
                <thead className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--color-border)]">
                    <tr>
                        {selection && (
                            <th className="h-10 px-3 text-left align-middle">
                                <SelectionCheckbox
                                    checked={headerState}
                                    onToggle={() => selection.setMany(orderedIds, headerState !== true)}
                                    label={headerState === true ? "Desmarcar os leads da página" : "Selecionar os leads da página"}
                                    disabled={rows.length === 0}
                                />
                            </th>
                        )}
                        {columns.map((key) => {
                            const sortable = isSortableColumn(key)
                            const active = sort?.coluna === key
                            const Icon = !active ? ArrowUpDown : sort.direcao === "asc" ? ArrowUp : ArrowDown
                            const label = columnLabel(key, fields)
                            return (
                                <th key={key} scope="col" className="h-10 px-3 text-left align-middle text-xs font-semibold text-muted-foreground" aria-sort={active ? (sort.direcao === "asc" ? "ascending" : "descending") : "none"}>
                                    {sortable ? (
                                        <button type="button" onClick={() => onSort(key)} className={cn("inline-flex max-w-full items-center gap-1 transition-colors hover:text-foreground", active && "text-foreground")}>
                                            <span className="truncate">{label}</span>
                                            <Icon className={cn("h-3 w-3 shrink-0", !active && "opacity-40")} aria-hidden />
                                        </button>
                                    ) : (
                                        <span className="truncate">{label}</span>
                                    )}
                                </th>
                            )
                        })}
                        <th className="h-10 px-3 text-right align-middle text-xs font-semibold text-muted-foreground">
                            <span className="sr-only">Ações</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {virtualize ? (
                        <>
                            {padTop > 0 && <tr style={{ height: padTop }} aria-hidden><td colSpan={colSpan} /></tr>}
                            {items.map((item) => row(rows[item.index]!))}
                            {padBottom > 0 && <tr style={{ height: padBottom }} aria-hidden><td colSpan={colSpan} /></tr>}
                        </>
                    ) : (
                        <AnimatePresence initial={false}>{rows.map((lead) => row(lead))}</AnimatePresence>
                    )}
                </tbody>
            </table>
        </div>
    )
}
