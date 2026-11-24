"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Smartphone } from "lucide-react"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import type { ConversationNumberDto } from "../types"

/** Situação do número na dica do selo. */
export function conversationNumberSituation(numero: ConversationNumberDto): "Ativo" | "Desativado" | "Removido" {
    if (numero.removido) return "Removido"
    return numero.ativo ? "Ativo" : "Desativado"
}

interface ConversationNumberBadgeProps {
    /** Número da conversa; `null` = conversa antiga sem número. */
    numero: ConversationNumberDto | null
    /** No item da lista o selo fica dentro de um botão: sem foco próprio. No cabeçalho, focável (dica pelo teclado). */
    focusable?: boolean
    className?: string
}

/**
 * Selo do número de WhatsApp da conversa (ZC-37), no item da lista e no cabeçalho: o nome do número e, na dica, nome,
 * nome verificado, número e situação. Número desativado ou removido aparece apagado.
 */
export function ConversationNumberBadge({ numero, focusable = false, className }: ConversationNumberBadgeProps) {
    const reduceMotion = useReducedMotion()
    const unusable = !numero || numero.removido || !numero.ativo
    const content = numero ? (
        <span className="block space-y-0.5 text-xs">
            <span className="block font-semibold">{numero.titulo}</span>
            {numero.nomeVerificado && <span className="block">Nome verificado: {numero.nomeVerificado}</span>}
            {numero.exibicao && <span className="block">Número: {numero.exibicao}</span>}
            <span className="block">Situação: {conversationNumberSituation(numero)}</span>
        </span>
    ) : (
        <span className="text-xs">Conversa sem número de WhatsApp.</span>
    )
    return (
        <Tooltip content={content}>
            <motion.span
                data-numero={numero?.id ?? "sem"}
                tabIndex={focusable ? 0 : undefined}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                aria-label={numero ? `Número ${numero.titulo} (${conversationNumberSituation(numero)})` : "Sem número"}
                className={cn(
                    "inline-flex max-w-[160px] items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    unusable ? "bg-muted text-muted-foreground line-through decoration-1" : "bg-primary/10 text-primary",
                    className,
                )}
            >
                <Smartphone className="h-2.5 w-2.5 shrink-0" aria-hidden />
                <span className="truncate">{numero ? numero.titulo : "Sem número"}</span>
            </motion.span>
        </Tooltip>
    )
}
