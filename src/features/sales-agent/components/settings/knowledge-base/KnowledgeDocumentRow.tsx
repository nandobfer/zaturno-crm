"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileSpreadsheet, FileText, ListChecks, Loader2, RefreshCw, RotateCcw, Trash2 } from "lucide-react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { IconAction } from "@/components/crm/icon-action"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { formatBytes } from "@/features/storage/usage"
import { KNOWLEDGE_FORMAT_LABELS, KNOWLEDGE_MESSAGES, KNOWLEDGE_STATUS_LABELS, type KnowledgeStatus } from "../../../knowledge/constants"
import type { KnowledgeDocumentDto } from "../../../knowledge/types"

const STATUS_CLASS: Record<KnowledgeStatus, string> = {
    processando: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
    ativo: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    inativo: "bg-muted text-muted-foreground",
    erro: "bg-destructive/10 text-destructive",
}

/** O que a linha diz enquanto a IA lê ("Lendo 3 de 12 partes", "Gerando sugestões"…). */
export function readingLabel(doc: Pick<KnowledgeDocumentDto, "leitura">): string {
    const { estado, lidas, total } = doc.leitura
    if (estado === "pendente") return "Na fila para leitura"
    if (estado === "lendo") return total > 1 ? `Lendo ${Math.min(lidas + 1, total)} de ${total} partes` : "Lendo o documento"
    if (estado === "analisando") return "Gerando sugestões"
    return ""
}

interface RowProps {
    doc: KnowledgeDocumentDto
    onToggle: (ativo: boolean) => void
    onReplace: () => void
    onReview: () => void
    onDelete: () => void
    onRetry: () => void
    retrying: boolean
}

/** Linha do documento: nome, descrição, tipo, tamanho, envio, status e ações. */
export function KnowledgeDocumentRow({ doc, onToggle, onReplace, onReview, onDelete, onRetry, retrying }: RowProps) {
    const Icon = doc.formato === "planilha" ? FileSpreadsheet : FileText
    const ready = doc.status === "ativo" || doc.status === "inativo"
    const progress = doc.leitura.total > 0 ? Math.round((doc.leitura.lidas / doc.leitura.total) * 100) : 0
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{doc.nome}</span>
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.span key={doc.status} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.15 }} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[doc.status])}>
                                {doc.status === "processando" && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
                                {KNOWLEDGE_STATUS_LABELS[doc.status]}
                            </motion.span>
                        </AnimatePresence>
                    </div>
                    {doc.descricao && <p className="truncate text-xs text-muted-foreground">{doc.descricao}</p>}
                    <p className="text-xs text-muted-foreground">
                        {KNOWLEDGE_FORMAT_LABELS[doc.formato]} · {formatBytes(doc.tamanho)} · {format(new Date(doc.enviadoEm), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        {doc.enviadoPor ? ` por ${doc.enviadoPor}` : ""}
                    </p>
                    <AnimatePresence initial={false}>
                        {doc.status === "processando" && (
                            <motion.div key="reading" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-1 space-y-1">
                                <p className="text-xs text-sky-700 dark:text-sky-300">{readingLabel(doc)}</p>
                                {doc.leitura.total > 1 && (
                                    <div className="h-1 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={`Leitura de ${doc.nome}`}>
                                        <motion.div className="h-full bg-sky-500" animate={{ width: `${progress}%` }} transition={{ duration: 0.3 }} />
                                    </div>
                                )}
                            </motion.div>
                        )}
                        {doc.status === "erro" && (
                            <motion.div key="error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-1 flex flex-wrap items-center gap-2">
                                <p className="text-xs text-destructive">{doc.leitura.erro ?? KNOWLEDGE_MESSAGES.readError}</p>
                                <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5" disabled={retrying} onClick={onRetry}>
                                    {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden />} Tentar novamente
                                </Button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
            <div className="flex items-center gap-1 self-end sm:self-auto">
                <Switch checked={doc.ativo} disabled={!ready} onCheckedChange={onToggle} aria-label={doc.ativo ? `Inativar ${doc.nome}` : `Ativar ${doc.nome}`} title={ready ? undefined : "Disponível depois da leitura"} />
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!ready} onClick={onReview}>
                    <ListChecks className="h-4 w-4" aria-hidden /> Ver sugestões
                    {doc.sugestoesPendentes > 0 && <span className="rounded-full bg-violet-500/15 px-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300">{doc.sugestoesPendentes}</span>}
                </Button>
                <IconAction icon={RefreshCw} label={`Substituir arquivo de ${doc.nome}`} onClick={onReplace} />
                <IconAction icon={Trash2} tone="danger" label={`Excluir ${doc.nome}`} onClick={onDelete} />
            </div>
        </motion.li>
    )
}
