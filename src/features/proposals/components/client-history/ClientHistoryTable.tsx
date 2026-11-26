"use client"

import { AnimatePresence, motion } from "framer-motion"
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ClientDocumentDto } from "../../types"
import type { HistoryGroupView } from "../../utils/client-history"
import { ClientHistoryRow, HISTORY_COLUMNS, HISTORY_GRID, type ClientHistoryRowActions } from "./ClientHistoryRow"

const TH = "text-left text-xs font-medium uppercase tracking-wider text-muted-foreground"
const rowMotion = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
const versionsMotion = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

interface ClientHistoryTableProps {
    groups: HistoryGroupView[]
    actionsOf: (doc: ClientDocumentDto) => ClientHistoryRowActions
    isExpanded: (key: string, autoExpand: boolean) => boolean
    onToggle: (key: string, autoExpand: boolean) => void
    /** Toggle "Expandir todas as versões": só quando alguma proposta tem mais de uma versão. */
    expandAll: { active: boolean; visible: boolean; onToggle: () => void }
}

/**
 * Tabela do histórico do cliente (mesmo visual da lista de Oportunidades do Classificador): uma linha por
 * cotação e por documento de proposta; as versões anteriores abrem e fecham abaixo da mais recente.
 */
export function ClientHistoryTable({ groups, actionsOf, isExpanded, onToggle, expandAll }: ClientHistoryTableProps) {
    return (
        <div className="space-y-2">
            {expandAll.visible && (
                <div className="flex justify-end">
                    <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" aria-pressed={expandAll.active} onClick={expandAll.onToggle}>
                        {expandAll.active ? <ChevronsDownUp className="mr-1.5 h-4 w-4" aria-hidden /> : <ChevronsUpDown className="mr-1.5 h-4 w-4" aria-hidden />}
                        {expandAll.active ? "Recolher todas as versões" : "Expandir todas as versões"}
                    </Button>
                </div>
            )}
            <div className="overflow-x-auto">
                <div role="table" aria-label="Histórico de cotações e propostas" style={{ minWidth: 980 }}>
                    <div role="row" style={{ gridTemplateColumns: HISTORY_COLUMNS }} className={cn(HISTORY_GRID, "border-b py-3")}>
                        <span role="columnheader" className={TH}>Proposta/Cotação</span>
                        <span role="columnheader" className={TH}>Filial</span>
                        <span role="columnheader" className={TH}>Data de envio</span>
                        <span role="columnheader" className={TH}>Vencimento</span>
                        <span role="columnheader" className={TH}>Vendedor/Atendente</span>
                        <span role="columnheader" className={TH}>Status</span>
                        <span role="columnheader" className="sr-only">Ações</span>
                    </div>
                    <AnimatePresence initial={false}>
                        {groups.map((group) => {
                            const expanded = group.anteriores.length > 0 && isExpanded(group.key, group.autoExpand)
                            return (
                                <motion.div key={group.key} {...rowMotion} role="rowgroup">
                                    <ClientHistoryRow
                                        doc={group.principal}
                                        actions={actionsOf(group.principal)}
                                        expandable={group.anteriores.length > 0 ? { expanded, count: group.anteriores.length, onToggle: () => onToggle(group.key, group.autoExpand) } : undefined}
                                    />
                                    <AnimatePresence initial={false}>
                                        {expanded && (
                                            <motion.div key="versions" {...versionsMotion} className="overflow-hidden">
                                                {group.anteriores.map((doc) => (
                                                    <ClientHistoryRow key={doc.id} doc={doc} actions={actionsOf(doc)} version />
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </motion.div>
                            )
                        })}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    )
}
