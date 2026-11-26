"use client"

import { motion, useReducedMotion } from "framer-motion"
import { BadgeCheck, Smartphone } from "lucide-react"
import { Tooltip } from "@/components/zaturno/tooltip"
import { cn } from "@/lib/utils"
import { WHATSAPP_CHANNEL_DESCRIPTIONS } from "@/features/whatsapp/numbers/channel"
import type { ConversationNumberDto } from "../types"

export type ConversationNumberSituation = "Ativo" | "Desativado" | "Removido" | "Conectada" | "Desconectada"

/** Situação do número na dica do selo (WhatsApp Web ativo mostra a conexão do celular). */
export function conversationNumberSituation(numero: ConversationNumberDto): ConversationNumberSituation {
    if (numero.removido) return "Removido"
    if (!numero.ativo) return "Desativado"
    if (numero.canal === "web") return numero.conectada ? "Conectada" : "Desconectada"
    return "Ativo"
}

const SITUATION_TONE: Record<ConversationNumberSituation, string> = {
    Ativo: "text-success",
    Conectada: "text-success",
    Desconectada: "text-warning",
    Desativado: "text-muted-foreground",
    Removido: "text-danger",
}

interface ConversationNumberBadgeProps {
    /** Número da conversa; `null` = conversa antiga sem número. */
    numero: ConversationNumberDto | null
    /** No item da lista o selo fica dentro de um botão: sem foco próprio. No cabeçalho, focável (dica pelo teclado). */
    focusable?: boolean
    className?: string
}

function BadgeTooltip({ numero }: { numero: ConversationNumberDto }) {
    const web = numero.canal === "web"
    const Icon = web ? Smartphone : BadgeCheck
    const situation = conversationNumberSituation(numero)
    return (
        <span className="block min-w-44 space-y-1 text-xs">
            <span className="flex items-center gap-1.5 font-semibold">
                <Icon className={cn("h-3.5 w-3.5 shrink-0", web ? "text-muted-foreground" : "text-primary")} aria-hidden />
                <span className="truncate">{numero.titulo}</span>
            </span>
            {numero.canal && <span className="block text-muted-foreground">{WHATSAPP_CHANNEL_DESCRIPTIONS[numero.canal]}</span>}
            {numero.exibicao && <span className="block">Número: {numero.exibicao}</span>}
            {numero.nomeVerificado && <span className="block">{web ? "Perfil" : "Nome verificado"}: {numero.nomeVerificado}</span>}
            <span className="block">
                Situação: <span className={cn("font-medium", SITUATION_TONE[situation])}>{situation}</span>
            </span>
        </span>
    )
}

/**
 * Selo do número de WhatsApp da conversa (ZC-37), no item da lista e no cabeçalho. ZC-47: número da Meta com o ícone de
 * "oficial" (verificado) em destaque; instância de WhatsApp Web com o ícone de celular, sem selo. Hover e foco com
 * destaque suave e animado. Na dica: nome e ícone, origem ("WhatsApp oficial (Meta)" ou "WhatsApp Web"), número, nome
 * verificado ou do perfil e a situação com cor. Número desativado, removido ou desconectado aparece apagado.
 */
export function ConversationNumberBadge({ numero, focusable = false, className }: ConversationNumberBadgeProps) {
    const reduceMotion = useReducedMotion()
    const situation = numero ? conversationNumberSituation(numero) : null
    const unusable = !numero || situation === "Removido" || situation === "Desativado"
    const web = numero?.canal === "web"
    const Icon = web || !numero ? Smartphone : BadgeCheck
    const content = numero ? <BadgeTooltip numero={numero} /> : <span className="text-xs">Conversa sem número de WhatsApp.</span>
    return (
        <Tooltip content={content}>
            <motion.span
                data-numero={numero?.id ?? "sem"}
                data-canal={numero?.canal ?? "sem"}
                tabIndex={focusable ? 0 : undefined}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                whileHover={reduceMotion ? undefined : { scale: 1.04 }}
                whileFocus={reduceMotion ? undefined : { scale: 1.04 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                aria-label={numero ? `Número ${numero.titulo} (${numero.canal ? `${WHATSAPP_CHANNEL_DESCRIPTIONS[numero.canal]}, ` : ""}${situation})` : "Sem número"}
                className={cn(
                    "inline-flex max-w-[160px] items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    unusable
                        ? "bg-muted text-muted-foreground line-through decoration-1"
                        : situation === "Desconectada"
                          ? "bg-warning/10 text-warning hover:bg-warning/15"
                          : "bg-primary/10 text-primary hover:bg-primary/15",
                    className,
                )}
            >
                <Icon className={cn("h-2.5 w-2.5 shrink-0", !web && numero && !unusable && "fill-primary/20")} aria-hidden data-icone={web || !numero ? "celular" : "oficial"} />
                <span className="truncate">{numero ? numero.titulo : "Sem número"}</span>
            </motion.span>
        </Tooltip>
    )
}
