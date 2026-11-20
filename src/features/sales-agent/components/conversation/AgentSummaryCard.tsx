"use client"

import { useState } from "react"
import { format } from "date-fns"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown, Link2, NotebookText } from "lucide-react"
import type { ConversationEventDto } from "@/features/conversations/types"

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null)

/**
 * Nota de resumo do Agente Vendedor na linha do tempo (só para a equipe — nunca vai ao cliente):
 * motivo, necessidade e o resumo completo ao expandir. Sem cliente vinculado, lembra de Vincular
 * (o botão do cabeçalho da conversa).
 */
export function AgentSummaryCard({ event }: { event: ConversationEventDto }) {
    const [open, setOpen] = useState(false)
    const motivo = text(event.dados.motivo)
    const necessidade = text(event.dados.necessidade)
    const body = text(event.dados.texto)
    const quote = text(event.dados.quoteCodigo)
    return (
        <div className="my-2 flex justify-center" data-event="agente_resumo">
            <div className="w-full max-w-[85%] rounded-lg border border-sky-200 bg-sky-50 text-sky-950 shadow-sm dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
                <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
                    <NotebookText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold">Resumo do agente{motivo ? ` · ${motivo}` : ""}</span>
                        {necessidade && <span className="block truncate text-xs opacity-80">{necessidade}</span>}
                        {quote && <span className="block text-xs font-medium">Cotação montada: {quote}</span>}
                    </span>
                    <span className="text-[10px] tabular-nums opacity-60">{format(new Date(event.em), "HH:mm")}</span>
                    <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
                        <ChevronDown className="h-4 w-4" aria-hidden />
                    </motion.span>
                </button>
                <AnimatePresence initial={false}>
                    {open && body && (
                        <motion.div key="body" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                            <pre className="whitespace-pre-wrap border-t border-sky-200 px-3 py-2 font-sans text-xs dark:border-sky-900/60">{body}</pre>
                        </motion.div>
                    )}
                </AnimatePresence>
                {event.dados.semCliente === true && (
                    <p className="flex items-center gap-1.5 border-t border-sky-200 px-3 py-1.5 text-[11px] dark:border-sky-900/60">
                        <Link2 className="h-3 w-3" aria-hidden /> Vincule o contato a um cliente (botão Vincular) para criar a cotação com os produtos escolhidos.
                    </p>
                )}
            </div>
        </div>
    )
}
