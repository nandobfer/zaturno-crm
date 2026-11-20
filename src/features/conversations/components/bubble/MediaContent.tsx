"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Download, ImageOff, Loader2, Play, RotateCcw } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { MessageDto } from "../../types"
import { bubbleMediaSrc, messageMediaSrc } from "../../utils/media-display"
import { useTranscribeMessage } from "../../hooks/useTranscribeMessage"
import { isTranscribableAudio } from "../../utils/transcription"
import { AudioPlayer } from "./AudioPlayer"
import { AudioTranscript } from "./AudioTranscript"
import { DocumentChip } from "./DocumentChip"

interface MediaContentProps {
    message: MessageDto
    slug: string
    conversationId: string
    onOpen?: (message: MessageDto) => void
}

function UploadProgress({ progress }: { progress: number | null | undefined }) {
    return (
        <AnimatePresence>
            {progress !== undefined && progress !== null && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 flex items-center justify-center rounded-md bg-black/35 text-xs font-semibold text-white"
                    role="progressbar"
                    aria-valuenow={progress}
                    aria-label="Enviando arquivo"
                >
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden /> {progress}%
                </motion.div>
            )}
        </AnimatePresence>
    )
}

function Unavailable({ expired, onRetry }: { expired: boolean; onRetry: () => void }) {
    return (
        <div className="flex h-24 w-60 max-w-full flex-col items-center justify-center gap-1.5 rounded-md bg-black/5 text-center text-xs text-wa-muted" role="status">
            <ImageOff className="h-5 w-5" aria-hidden />
            {expired ? "Esta mídia não está mais disponível no WhatsApp." : "Não foi possível carregar a mídia."}
            {!expired && (
                <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-semibold text-wa-link hover:underline">
                    <RotateCcw className="h-3 w-3" aria-hidden /> Tentar novamente
                </button>
            )}
        </div>
    )
}

/** Transcrição do áudio recebido, com "Transcrever"/"Tentar de novo" (resposta otimista). */
function MessageTranscript({ message, conversationId }: { message: MessageDto; conversationId: string }) {
    const transcribe = useTranscribeMessage(conversationId)
    const canRequest = !message.id.startsWith("temp-")
    return <AudioTranscript transcricao={message.conteudo.midia?.transcricao} pending={transcribe.isPending} onTranscribe={canRequest ? () => transcribe.mutate(message) : undefined} />
}

/** Foto, vídeo, figurinha, documento e áudio no padrão do WhatsApp Web. */
export function MediaContent({ message, slug, conversationId, onOpen }: MediaContentProps) {
    const media = message.conteudo.midia
    const [attempt, setAttempt] = useState(0)
    const [failed, setFailed] = useState(false)
    const [loaded, setLoaded] = useState(false)
    if (!media) return null
    const out = message.direcao === "saida"
    const src = bubbleMediaSrc(message, slug, conversationId, attempt)
    const expired = media.status === "expirada"
    const retry = () => {
        setFailed(false)
        setLoaded(false)
        setAttempt((value) => value + 1)
    }
    if (expired || failed) return <Unavailable expired={expired} onRetry={retry} />
    const progress = message.local?.progress
    const kind = message.tipo === "sticker" ? "sticker" : media.mediaType

    if (kind === "document" || kind === "other") {
        const downloadable = !message.id.startsWith("temp-")
        return (
            <DocumentChip
                fileName={media.fileName}
                mimeType={media.mimeType}
                fileSize={media.fileSize}
                out={out}
                action={
                    downloadable && (
                        <a href={messageMediaSrc(slug, conversationId, message.id, { download: true })} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-wa-icon/40 text-wa-icon hover:text-wa-text" aria-label={`Baixar ${media.fileName ?? "documento"}`}>
                            <Download className="h-4 w-4" aria-hidden />
                        </a>
                    )
                }
            >
                <UploadProgress progress={progress} />
            </DocumentChip>
        )
    }

    if (kind === "audio") {
        if (!src) return <Skeleton className="h-12 w-64 bg-black/5" />
        return (
            <>
                <div className="relative">
                    <AudioPlayer src={src} voice={Boolean(media.voz)} out={out} fallbackDuration={media.duracaoSegundos} onError={() => setFailed(true)} />
                    <UploadProgress progress={progress} />
                </div>
                {isTranscribableAudio(message) && <MessageTranscript message={message} conversationId={conversationId} />}
            </>
        )
    }

    const sticker = kind === "sticker"
    const box = sticker ? "h-40 w-40" : "max-h-[330px] w-[300px] max-w-full"
    return (
        <button
            type="button"
            onClick={() => !sticker && src && onOpen?.(message)}
            className={cn("relative block overflow-hidden rounded-md", sticker ? "cursor-default" : "cursor-zoom-in", !loaded && (sticker ? "h-40 w-40" : "h-48 w-[300px] max-w-full"))}
            aria-label={sticker ? "Figurinha" : kind === "video" ? "Abrir vídeo" : "Abrir foto"}
        >
            {!loaded && <Skeleton className={cn("absolute inset-0", sticker ? "bg-transparent" : "bg-black/10")} />}
            {src &&
                (kind === "video" ? (
                    <video src={src} preload="metadata" muted playsInline className={cn(box, "object-cover")} onLoadedData={() => setLoaded(true)} onError={() => setFailed(true)} />
                ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- URL assinada/blob: sem otimização do Next
                    <img src={src} alt={media.caption ?? (sticker ? "Figurinha" : "Foto")} className={cn(box, sticker ? "object-contain" : "object-cover")} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
                ))}
            {kind === "video" && loaded && (
                <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-white">
                        <Play className="h-6 w-6 fill-current" />
                    </span>
                </span>
            )}
            <UploadProgress progress={progress} />
        </button>
    )
}
