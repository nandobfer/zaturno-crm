"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Ban, CheckCircle2, ChevronDown, CornerUpLeft, FilePen, History, PencilLine, PlusCircle, Send, ShieldAlert, Undo2, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { CampaignHistoryItemDto } from "../../types"
import { ChangeDiff } from "../change/ChangeDiff"
import { summaryContainer, summaryItem } from "../wizard/summary/SummaryParts"

const NEUTRAL = "bg-muted text-muted-foreground"

const ICON: Record<CampaignHistoryItemDto["acao"], { icon: LucideIcon; tone: string }> = {
    criar: { icon: PlusCircle, tone: NEUTRAL },
    submeter: { icon: Send, tone: "bg-primary/10 text-primary" },
    devolver: { icon: CornerUpLeft, tone: "bg-accent-orange-subtler text-accent-orange" },
    retirar: { icon: Undo2, tone: NEUTRAL },
    aprovar: { icon: CheckCircle2, tone: "bg-success text-success" },
    autoaprovar: { icon: ShieldAlert, tone: "bg-warning text-warning" },
    alterar_em_aprovacao: { icon: PencilLine, tone: "bg-primary/10 text-primary" },
    alteracao_enviar: { icon: FilePen, tone: "bg-primary/10 text-primary" },
    alteracao_aprovar: { icon: CheckCircle2, tone: "bg-success text-success" },
    alteracao_autoaprovar: { icon: ShieldAlert, tone: "bg-warning text-warning" },
    alteracao_devolver: { icon: CornerUpLeft, tone: "bg-accent-orange-subtler text-accent-orange" },
    alteracao_retirar: { icon: Undo2, tone: NEUTRAL },
    alteracao_descartar_abortada: { icon: Ban, tone: NEUTRAL },
    alteracao_descartar_encerrada: { icon: Ban, tone: NEUTRAL },
}

const JUSTIFIED = new Set<CampaignHistoryItemDto["acao"]>(["autoaprovar", "alteracao_autoaprovar"])

/**
 * Histórico da campanha (linha do tempo): criação, cada passo da aprovação e das alterações em andamento
 * (#293), com quem fez, quando e a observação. A alteração aprovada abre o que mudou (antes → depois).
 */
export function CampaignHistory({ items, className }: { items: CampaignHistoryItemDto[]; className?: string }) {
    const reduceMotion = useReducedMotion()
    if (!items.length) return null
    return (
        <section aria-labelledby="campaign-history-title" className={cn("space-y-3", className)}>
            <h3 id="campaign-history-title" className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-primary" aria-hidden /> Histórico da campanha
            </h3>
            <motion.ol aria-label="Histórico da campanha" variants={summaryContainer} initial={reduceMotion ? false : "hidden"} animate="visible" className="relative space-y-3 border-l pl-5">
                {items.map((item, index) => (
                    <HistoryItem key={`${item.acao}-${item.em}-${index}`} item={item} />
                ))}
            </motion.ol>
        </section>
    )
}

function HistoryItem({ item }: { item: CampaignHistoryItemDto }) {
    const [open, setOpen] = useState(false)
    const reduceMotion = useReducedMotion()
    const meta = ICON[item.acao] ?? ICON.criar
    const Icon = meta.icon
    const diff = item.diff ?? []
    const title = (
        <>
            <span className="font-medium">{item.label}</span>
            {item.userNome !== "Sistema" && <span className="text-muted-foreground"> por {item.userNome}</span>}
        </>
    )
    return (
        <motion.li variants={summaryItem} className="relative">
            <span className={cn("absolute -left-[31px] top-0 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-card", meta.tone)} aria-hidden>
                <Icon className="h-3 w-3" />
            </span>
            {diff.length ? (
                <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex items-center gap-1 rounded-sm text-left text-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span>{title}</span>
                    <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduceMotion ? 0 : 0.2 }} className="text-muted-foreground">
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                    </motion.span>
                    <span className="sr-only">{open ? "Esconder o que mudou" : "Ver o que mudou"}</span>
                </button>
            ) : (
                <p className="text-sm">{title}</p>
            )}
            <p className="text-xs tabular-nums text-muted-foreground">{format(new Date(item.em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p>
            {item.observacao && (
                <p className="mt-1 whitespace-pre-line rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs">
                    <span className="font-medium">{JUSTIFIED.has(item.acao) ? "Justificativa: " : "Observação: "}</span>
                    {item.observacao}
                </p>
            )}
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div key="diff" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: reduceMotion ? 0 : 0.2 }} className="overflow-hidden">
                        <ChangeDiff lines={diff} className="mt-2" />
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.li>
    )
}
