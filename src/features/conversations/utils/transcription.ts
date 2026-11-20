import type { MessageContent, MessageTranscription } from "@/lib/db/models/Message"

/**
 * Regras puras da transcrição de áudio (GO-DEV-768), usadas no servidor e no balão. Só áudio
 * RECEBIDO do cliente é transcrito; áudio enviado pela equipe nunca tem transcrição.
 */

/** Situação mostrada abaixo do player. `antiga` = áudio sem transcrição (oferece "Transcrever"). */
export type TranscriptionView = "antiga" | "transcrevendo" | "pronta" | "falha"

interface AudioLike {
    direcao: "entrada" | "saida"
    tipo: string
    conteudo?: MessageContent | null
}

/** A mensagem é um áudio recebido do cliente (transcrevível)? */
export function isTranscribableAudio(message: AudioLike): boolean {
    return message.direcao === "entrada" && message.tipo === "media" && message.conteudo?.midia?.mediaType === "audio"
}

export function transcriptionView(transcricao: Pick<MessageTranscription, "status"> | null | undefined): TranscriptionView {
    if (!transcricao) return "antiga"
    if (transcricao.status === "pronta") return "pronta"
    if (transcricao.status === "falha") return "falha"
    return "transcrevendo"
}

/** Texto da transcrição pronta (vazio quando não há). */
export function readyTranscript(content: MessageContent | null | undefined): string {
    const transcricao = content?.midia?.transcricao
    return transcricao?.status === "pronta" ? (transcricao.texto ?? "").trim() : ""
}

/** A transcrição ficou presa em processamento (servidor caiu no meio): pode recomeçar. */
export const TRANSCRIPTION_STALE_MS = 5 * 60_000

export function isStaleProcessing(transcricao: Pick<MessageTranscription, "status" | "iniciadaEm"> | null | undefined, now: Date = new Date()): boolean {
    if (transcricao?.status !== "processando") return false
    return !transcricao.iniciadaEm || now.getTime() - new Date(transcricao.iniciadaEm).getTime() > TRANSCRIPTION_STALE_MS
}
