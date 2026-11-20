"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AudioLines, Loader2, RotateCcw } from "lucide-react"
import type { MessageTranscription } from "@/lib/db/models/Message"
import { transcriptionView } from "../../utils/transcription"

interface AudioTranscriptProps {
    transcricao: Pick<MessageTranscription, "status" | "texto"> | null | undefined
    /** "Transcrever" e "Tentar de novo" (qualquer pessoa que veja a conversa). */
    onTranscribe?: () => void
    pending?: boolean
}

/** Mais que isto (≈ 4 linhas no balão) mostra o começo e "Ver mais". */
export const TRANSCRIPT_PREVIEW_CHARS = 200
const PREVIEW_LINES = 4

export function isLongTranscript(text: string): boolean {
    return text.length > TRANSCRIPT_PREVIEW_CHARS || text.split("\n").length > PREVIEW_LINES
}

const linkClass = "inline-flex items-center gap-1 font-semibold text-wa-link hover:underline disabled:opacity-60"

/**
 * Transcrição abaixo do player do áudio recebido (GO-DEV-768): "Transcrevendo…", o texto com o
 * rótulo "Transcrição automática" (só leitura), "Não foi possível transcrever" + "Tentar de novo" ou,
 * no áudio antigo, "Transcrever". O player continua disponível em todos os estados.
 */
export function AudioTranscript({ transcricao, onTranscribe, pending = false }: AudioTranscriptProps) {
    const reduceMotion = useReducedMotion()
    const [expanded, setExpanded] = useState(false)
    const view = transcriptionView(transcricao)
    const text = (transcricao?.texto ?? "").trim()
    const long = isLongTranscript(text)
    const transition = { duration: reduceMotion ? 0 : 0.18, ease: "easeOut" as const }
    const fade = { initial: { opacity: 0, y: reduceMotion ? 0 : -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0 }, transition }

    return (
        <div className="mt-1 w-64 max-w-full text-[13px]" data-transcricao={view}>
            <AnimatePresence mode="wait" initial={false}>
                {view === "transcrevendo" && (
                    <motion.p key="transcrevendo" {...fade} role="status" className="flex items-center gap-1.5 text-xs italic text-wa-muted">
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Transcrevendo…
                    </motion.p>
                )}
                {view === "pronta" && (
                    <motion.div key="pronta" {...fade}>
                        <p className="mb-0.5 flex items-center gap-1 text-[11px] text-wa-muted">
                            <AudioLines className="h-3 w-3" aria-hidden /> Transcrição automática
                        </p>
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.p
                                key={expanded ? "inteira" : "inicio"}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={transition}
                                className={long && !expanded ? "line-clamp-4 whitespace-pre-wrap break-words" : "whitespace-pre-wrap break-words"}
                            >
                                {text}
                            </motion.p>
                        </AnimatePresence>
                        {long && (
                            <button type="button" onClick={() => setExpanded((value) => !value)} className={`${linkClass} mt-0.5 text-xs`} aria-expanded={expanded}>
                                {expanded ? "Ver menos" : "Ver mais"}
                            </button>
                        )}
                    </motion.div>
                )}
                {view === "falha" && (
                    <motion.p key="falha" {...fade} role="status" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-wa-muted">
                        Não foi possível transcrever
                        {onTranscribe && (
                            <button type="button" onClick={onTranscribe} disabled={pending} className={linkClass}>
                                <RotateCcw className="h-3 w-3" aria-hidden /> Tentar de novo
                            </button>
                        )}
                    </motion.p>
                )}
                {view === "antiga" && onTranscribe && (
                    <motion.div key="antiga" {...fade}>
                        <button type="button" onClick={onTranscribe} disabled={pending} className={`${linkClass} text-xs`}>
                            <AudioLines className="h-3 w-3" aria-hidden /> Transcrever
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
