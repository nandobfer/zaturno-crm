"use client"

import { motion } from "framer-motion"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { listContainer, listItem } from "@/components/motion/presets"
import { TableAction } from "@/features/cadastros/components/TableAction"
import type { AuditLogDto } from "../types"
import { ActionChip, EntityChip, OriginChip } from "./AuditLogChips"
import { DocumentIdCell } from "./AuditLogTable"

/**
 * Trilha de auditoria em cards, abaixo de 768 px (ZC-57): ação, origem e entidade no topo, o ID com o copiar sempre
 * visível, quem, em qual empresa e quando, e "Visualizar" abrindo o detalhe. Sem rolagem lateral.
 */
export function AuditLogCards({ logs, onView }: { logs: AuditLogDto[]; onView: (log: AuditLogDto) => void }) {
    return (
        <motion.ul key={logs.map((log) => log.id).join()} variants={listContainer} initial="hidden" animate="visible" className="flex flex-col gap-2" aria-label="Registros de auditoria">
            {logs.map((log) => (
                <motion.li key={log.id} variants={listItem} className="flex flex-col gap-2 rounded-md border p-3 text-sm" data-testid="audit-card">
                    <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <ActionChip action={log.acao} />
                            <OriginChip origem={log.origem} />
                            <EntityChip entity={log.entidade} />
                        </div>
                        <TableAction type="visualize" onClick={() => onView(log)} />
                    </div>
                    <DocumentIdCell id={log.entidadeId} alwaysShowCopy />
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                        <dt className="text-muted-foreground">Usuário</dt>
                        <dd className="break-words">{log.usuarioNome ?? <span className="italic text-muted-foreground">Usuário removido</span>}</dd>
                        <dt className="text-muted-foreground">Empresa</dt>
                        <dd className="break-words">{log.companyId ? (log.empresaNome ?? "—") : <span className="text-muted-foreground">Global</span>}</dd>
                        <dt className="text-muted-foreground">Data/Hora</dt>
                        <dd className="text-muted-foreground">{format(new Date(log.timestamp), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })}</dd>
                    </dl>
                </motion.li>
            ))}
        </motion.ul>
    )
}
