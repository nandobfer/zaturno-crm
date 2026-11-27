"use client"

import { motion } from "framer-motion"
import { BookOpen, Bot, User } from "lucide-react"
import { cn } from "@/lib/utils"
import { DocumentChip } from "@/features/conversations/components/bubble/DocumentChip"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { SIMULATED_QUOTE_FILE } from "../../constants"

export type SimulatorLine =
    /** `documentos`: documentos da base de conhecimento consultados na resposta (só no Simulador). */
    | { id: string; tipo: "texto"; autor: "cliente" | "agente"; texto: string; documentos?: string[]; naoSuportada?: boolean }
    /** Cotação que o agente enviaria em PDF: no simulador, o cartão do documento abre a prévia. */
    | { id: string; tipo: "cotacao"; autor: "agente"; texto: string; documento: QuotePreviewDto }

const bubble = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.18 } }

export { bubble as simulatorBubble }

/** Uma linha da conversa simulada: balão de texto ou o documento da cotação. */
export function SimulatorMessage({ line, onOpenQuote }: { line: SimulatorLine; onOpenQuote: (quote: QuotePreviewDto) => void }) {
    const client = line.autor === "cliente"
    return (
        <motion.li {...bubble} className={cn("flex items-end gap-2", client ? "justify-end" : "justify-start")}>
            {!client && <Bot className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
            {line.tipo === "cotacao" ? (
                <span className="max-w-[80%] rounded-lg bg-card p-1 shadow-sm">
                    <DocumentChip fileName={SIMULATED_QUOTE_FILE} mimeType="application/pdf" out={false} onOpen={() => onOpenQuote(line.documento)} />
                </span>
            ) : (
                <span className="flex max-w-[80%] flex-col gap-1">
                    <span className={cn("whitespace-pre-wrap rounded-lg px-3 py-2 text-sm shadow-sm", client ? "bg-primary text-primary-foreground" : "bg-card", line.naoSuportada && "italic opacity-80")}>{line.texto}</span>
                    {line.documentos && line.documentos.length > 0 && (
                        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <BookOpen className="h-3 w-3 shrink-0" aria-hidden /> Consultou: {line.documentos.join(", ")}
                        </motion.span>
                    )}
                </span>
            )}
            {client && <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
        </motion.li>
    )
}
