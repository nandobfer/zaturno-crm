"use client"

import { useState } from "react"
import { motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { toast } from "sonner"
import { IconButton } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { listContainer, tableRow } from "@/components/motion/presets"
import { TableAction } from "@/features/cadastros/components/TableAction"
import type { AuditLogDto } from "../types"
import { ActionChip, EntityChip, OriginChip } from "./AuditLogChips"

const TH = "text-left p-3 font-medium text-xs uppercase tracking-wider text-muted-foreground"

/** ID do documento encurtado, com o completo na dica e o botão de copiar (sempre visível nos cards: no toque não há hover). */
export function DocumentIdCell({ id, alwaysShowCopy = false }: { id: string; alwaysShowCopy?: boolean }) {
    const [copied, setCopied] = useState(false)
    if (!id) return <span className="italic text-muted-foreground">N/A</span>
    const shortId = id.length > 20 ? `${id.substring(0, 8)}...${id.substring(id.length - 4)}` : id
    const handleCopy = () => {
        void navigator.clipboard.writeText(id)
        setCopied(true)
        toast.success("ID copiado para a área de transferência")
        setTimeout(() => setCopied(false), 2000)
    }
    return (
        <div className="group flex items-center gap-2">
            <Tooltip content={id}>
                <span tabIndex={0} className="cursor-help border-b border-dotted border-muted-foreground/30 font-mono text-xs text-muted-foreground">
                    {shortId}
                </span>
            </Tooltip>
            <IconButton
                icon={copied ? "check" : "copy"}
                label="Copiar ID"
                size="sm"
                className={alwaysShowCopy ? undefined : "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"}
                onClick={handleCopy}
            />
        </div>
    )
}

export function AuditLogTable({ logs, onView }: { logs: AuditLogDto[]; onView: (log: AuditLogDto) => void }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full">
                <thead>
                    <tr className="border-b">
                        <th className={TH}>Ação</th>
                        <th className={TH}>Entidade</th>
                        <th className={TH}>ID do documento</th>
                        <th className={TH}>Usuário</th>
                        <th className={TH}>Empresa</th>
                        <th className={TH}>Data/Hora</th>
                        <th className={`${TH} text-right`}>Visualizar</th>
                    </tr>
                </thead>
                <motion.tbody key={logs.map((log) => log.id).join()} variants={listContainer} initial="hidden" animate="visible">
                    {logs.map((log) => (
                        <motion.tr key={log.id} variants={tableRow} className="border-b hover:bg-muted/50">
                            <td className="p-3">
                                <div className="flex flex-wrap items-center gap-1">
                                    <ActionChip action={log.acao} />
                                    <OriginChip origem={log.origem} />
                                </div>
                            </td>
                            <td className="p-3">
                                <EntityChip entity={log.entidade} />
                            </td>
                            <td className="p-3">
                                <DocumentIdCell id={log.entidadeId} />
                            </td>
                            <td className="p-3 text-sm">{log.usuarioNome ?? <span className="text-muted-foreground italic">Usuário removido</span>}</td>
                            <td className="p-3 text-sm">
                                {log.companyId ? (log.empresaNome ?? "—") : <span className="text-muted-foreground">Global</span>}
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">{format(new Date(log.timestamp), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })}</td>
                            <td className="p-3">
                                <div className="flex items-center justify-end">
                                    <TableAction type="visualize" onClick={() => onView(log)} />
                                </div>
                            </td>
                        </motion.tr>
                    ))}
                </motion.tbody>
            </table>
        </div>
    )
}
