"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import type { MessageDto, QuotedMessageDto } from "../../types"
import { messagePreviewText } from "../../utils/message-text"
import { QuotedPreview } from "../bubble/QuotedPreview"

/** Mensagem em resposta → formato da citação (mesmo do balão). */
export function quotedFromMessage(message: MessageDto): QuotedMessageDto {
    return { id: message.id, direcao: message.direcao, autorNome: message.autorNome, tipo: message.tipo, mediaType: message.conteudo.midia?.mediaType ?? null, previa: messagePreviewText(message.tipo, message.conteudo) }
}

interface ReplyBarProps {
    replyTo: MessageDto | null
    contactName: string
    onCancel: () => void
}

/** Barra "respondendo a..." acima do compositor, como no WhatsApp Web. */
export function ReplyBar({ replyTo, contactName, onCancel }: ReplyBarProps) {
    const reduceMotion = useReducedMotion()
    return (
        <AnimatePresence initial={false}>
            {replyTo && (
                <motion.div
                    key={replyTo.id}
                    initial={{ opacity: 0, height: 0, y: reduceMotion ? 0 : 8 }}
                    animate={{ opacity: 1, height: "auto", y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                    data-testid="reply-bar"
                >
                    <div className="mb-2 flex items-center gap-2">
                        <QuotedPreview quoted={quotedFromMessage(replyTo)} contactName={contactName} className="bg-wa-in" />
                        <button type="button" onClick={onCancel} className="shrink-0 rounded-full p-1.5 text-wa-icon hover:bg-black/5 hover:text-wa-text" aria-label="Cancelar resposta">
                            <X className="h-5 w-5" aria-hidden />
                        </button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
