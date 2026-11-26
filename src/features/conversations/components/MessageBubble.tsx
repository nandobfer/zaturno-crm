"use client"

import { format } from "date-fns"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Bot, Check, CheckCheck, Clock, RotateCcw, Smartphone } from "lucide-react"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { MessageDto } from "../types"
import { messageMediaSrc } from "../utils/media-display"
import { isTempId } from "../utils/timeline"
import { isBareVisualMedia, MessageBody } from "./bubble/MessageBody"
import { MessageMenu, ReactionButton } from "./bubble/MessageActions"
import { ReactionsBadge } from "./bubble/ReactionsBadge"

interface MessageBubbleProps {
    message: MessageDto
    conversationId: string
    contactName: string
    currentUserId: string | null
    /** Primeiro balão da sequência do mesmo lado: recebe a cauda. */
    firstOfSequence: boolean
    buttonsActive: boolean
    chosenButtonId: string | null
    canRetry: boolean
    /** Pode responder citando e reagir (mesmos guardas do texto). */
    canInteract?: boolean
    highlighted?: boolean
    onRetry?: (message: MessageDto) => void
    onReply?: (message: MessageDto) => void
    onReact?: (message: MessageDto, emoji: string) => void
    onOpenMedia?: (message: MessageDto) => void
    onJumpTo?: (messageId: string) => void
    /** Coluna estreita: balão pode ocupar mais da largura. */
    compact?: boolean
}

/**
 * Padrão WhatsApp: relógio = enviando; um check = enviada; dois checks = entregue; dois
 * checks azuis = lida; "!" = falha. Entregue/lida vêm do canal WhatsApp — nunca simulados.
 */
export function StatusIcon({ status, light = false }: { status: MessageDto["status"]; light?: boolean }) {
    const reduceMotion = useReducedMotion()
    const tone = light ? "text-white" : "text-wa-icon"
    const icon =
        status === "enviando" ? (
            <Clock className={cn("h-3 w-3", tone)} role="img" aria-label="Enviando" />
        ) : status === "falha" ? (
            <span className="text-[11px] font-bold text-danger" role="img" aria-label="Falha no envio">
                !
            </span>
        ) : status === "enviada" ? (
            <Check className={cn("h-3.5 w-3.5", tone)} role="img" aria-label="Enviada" />
        ) : status === "entregue" ? (
            <CheckCheck className={cn("h-3.5 w-3.5", tone)} role="img" aria-label="Entregue" />
        ) : status === "lida" ? (
            <CheckCheck className="h-3.5 w-3.5 text-wa-read" role="img" aria-label="Lida" />
        ) : null
    if (!icon) return null
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.span
                key={status}
                className="inline-flex"
                initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduceMotion ? undefined : { opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.16 }}
            >
                {icon}
            </motion.span>
        </AnimatePresence>
    )
}

/** Balão no padrão WhatsApp Web: entrada à esquerda (branco), saída à direita (verde), hora dentro. */
export function MessageBubble(props: MessageBubbleProps) {
    const { message, conversationId, contactName, currentUserId, firstOfSequence, canRetry, canInteract = false, highlighted, onRetry, onReply, onReact, compact = false } = props
    const reduceMotion = useReducedMotion()
    const slug = useCompanySlug()
    const out = message.direcao === "saida"
    const sticker = message.tipo === "sticker"
    const bareMedia = isBareVisualMedia(message)
    const interactive = canInteract && Boolean(message.canalMessageId) && !isTempId(message.id)
    const myReaction = (message.reacoes ?? []).find((reaction) => reaction.autor === "usuario" && reaction.userId === currentUserId)?.emoji ?? null
    const media = message.conteudo.midia
    const downloadHref = media && !isTempId(message.id) && media.status !== "expirada" ? messageMediaSrc(slug, conversationId, message.id, { download: true }) : null
    return (
        <motion.div
            initial={{ opacity: 0, y: reduceMotion ? 0 : 6, scale: reduceMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className={cn("group flex items-end gap-1 px-2", out ? "flex-row-reverse" : "flex-row", firstOfSequence ? "mt-2" : "mt-0.5", (message.reacoes?.length ?? 0) > 0 && "mb-3")}
            data-direction={out ? "out" : "in"}
            data-status={message.status}
            data-message-id={message.id}
        >
            <div
                className={cn(
                    "relative min-w-[84px] rounded-lg text-[13.5px] leading-[19px] text-wa-text",
                    compact ? "max-w-[85%]" : "max-w-[78%] md:max-w-[65%]",
                    sticker ? "bg-transparent p-0" : cn("px-2 pb-1 pt-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)]", out ? "bg-wa-out" : "bg-wa-in", bareMedia && "p-1"),
                    firstOfSequence && !sticker && (out ? "rounded-tr-none" : "rounded-tl-none"),
                    highlighted && "ring-2 ring-wa-read/70 transition-shadow",
                )}
            >
                {firstOfSequence && !sticker && (
                    <span
                        aria-hidden
                        data-bubble-tail={out ? "out" : "in"}
                        className={cn(
                            "absolute top-0 h-0 w-0 border-t-[8px]",
                            out ? "-right-2 border-r-[8px] border-r-transparent border-t-wa-out" : "-left-2 border-l-[8px] border-l-transparent border-t-wa-in",
                        )}
                    />
                )}
                <MessageMenu out={out} canReply={interactive && Boolean(onReply)} downloadHref={downloadHref} onReply={() => onReply?.(message)} />
                {out && firstOfSequence && message.autorNome && !sticker && (
                    <p className={cn("mb-0.5 flex items-center gap-1 text-[11px] font-semibold", message.autor === "agente" ? "text-sky-700 dark:text-sky-300" : "text-primary")}>
                        {message.autor === "agente" && <Bot className="h-3 w-3" aria-hidden />}
                        {message.autorNome}
                        {message.autorPerfil && (
                            <span className="font-normal text-wa-muted" data-autor-perfil>
                                · {message.autorPerfil}
                            </span>
                        )}
                    </p>
                )}
                {out && firstOfSequence && message.enviadaPeloCelular && !sticker && (
                    <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-wa-muted" data-enviada-pelo-celular>
                        <Smartphone className="h-3 w-3" aria-hidden /> Enviada pelo celular
                    </p>
                )}
                <MessageBody {...props} slug={slug} />
                <span
                    className={cn(
                        "absolute bottom-1 right-2 flex items-center gap-1 text-[11px] leading-none",
                        bareMedia ? "bottom-2 right-3 rounded-full bg-black/35 px-1.5 py-0.5 text-white" : sticker ? "rounded-full bg-white/90 px-1.5 py-0.5 text-wa-muted shadow-sm" : "text-wa-muted",
                    )}
                >
                    <time dateTime={message.em}>{format(new Date(message.em), "HH:mm")}</time>
                    {out && <StatusIcon status={message.status} light={bareMedia} />}
                </span>
                {out && message.status === "falha" && (
                    <div className="mt-1 flex items-center justify-between gap-2 border-t border-danger pt-1 text-[11px] text-danger">
                        <span className="min-w-0 truncate">{message.erro?.message ?? "Não enviada"}</span>
                        {canRetry && onRetry && (
                            <button type="button" onClick={() => onRetry(message)} className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline">
                                <RotateCcw className="h-3 w-3" aria-hidden /> Reenviar
                            </button>
                        )}
                    </div>
                )}
                <ReactionsBadge reactions={message.reacoes ?? []} out={out} contactName={contactName} />
            </div>
            {interactive && onReact && <ReactionButton current={myReaction} onReact={(emoji) => onReact(message, emoji)} />}
        </motion.div>
    )
}
