"use client"

import { useRef, type ReactNode } from "react"
import Link from "next/link"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { FileText, Lock, Mic, SendHorizontal, Smile } from "lucide-react"
import { Button } from "@/components/ui/button"
import { textMessageSchema } from "../schemas"
import type { useVoiceRecorder } from "../hooks/useVoiceRecorder"
import type { AttachKind } from "../utils/attachments"
import type { ComposerGuardResult } from "../utils/composer-guards"
import { AttachMenu } from "./composer/AttachMenu"
import { VoiceRecorderBar } from "./composer/VoiceRecorderBar"
import { EmojiPickerPopover } from "./EmojiPickerPopover"

type TextMessage = z.input<typeof textMessageSchema>

interface ComposerProps {
    guard: ComposerGuardResult
    /** Permissões do usuário (só UX — o servidor reaplica os guardas). */
    canReply: boolean
    canSendTemplate: boolean
    onSend: (texto: string) => void
    onFiles?: (files: File[], kind: AttachKind) => void
    onContact?: () => void
    onLocation?: () => void
    onInteractive?: () => void
    /** Abre o seletor de templates (sem ele, o botão não aparece). */
    onTemplate?: () => void
    recorder?: ReturnType<typeof useVoiceRecorder>
    onVoiceSend?: () => void
    /** Barra "respondendo a..." (acima do campo). */
    replyBar?: ReactNode
    /** WhatsApp Web desconectado (ZC-47): atalho "Reconectar" (só para quem gerencia as instâncias). */
    reconnectHref?: string | null
}

const ICON_BUTTON = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition-colors hover:bg-black/5 hover:text-wa-text disabled:cursor-not-allowed disabled:opacity-50"

/**
 * Compositor no padrão WhatsApp Web: "+" (anexos, contato, localização, interativas), emoji,
 * texto, microfone (voz) ou enviar. Os bloqueios dos guardas do compositor aparecem na ordem dos guardas; em
 * janela fechada ou contato sem conversa, oferece o seletor de template.
 */
export function Composer(props: ComposerProps) {
    const { guard, canReply, canSendTemplate, onSend, onFiles, recorder, onVoiceSend, replyBar } = props
    const reduceMotion = useReducedMotion()
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const form = useForm<TextMessage>({ resolver: zodResolver(textMessageSchema), defaultValues: { tipo: "text", texto: "" }, mode: "onChange" })
    const texto = form.watch("texto")
    const tooLong = form.formState.errors.texto?.message && texto.length > 0 ? form.formState.errors.texto.message : null
    const blocked = !guard.canSendText || !canReply
    const offerTemplate = guard.canSendTemplate && canSendTemplate && (guard.block === "janela_expirada" || guard.block === "sem_conversa")
    const recording = recorder?.status === "recording"

    const submit = form.handleSubmit((values) => {
        onSend(values.texto.trim())
        form.reset({ tipo: "text", texto: "" })
    })

    const insertEmoji = (emoji: string) => {
        const node = textarea.current
        const start = node?.selectionStart ?? texto.length
        const end = node?.selectionEnd ?? texto.length
        form.setValue("texto", `${texto.slice(0, start)}${emoji}${texto.slice(end)}`, { shouldValidate: true, shouldDirty: true })
        requestAnimationFrame(() => {
            node?.focus()
            node?.setSelectionRange(start + emoji.length, start + emoji.length)
        })
    }

    const { ref: registerRef, ...textField } = form.register("texto")

    return (
        <div className="shrink-0 border-t border-wa-border bg-wa-panel px-3 py-2">
            <AnimatePresence initial={false}>
                {(guard.message || (!canReply && !guard.block)) && (
                    <motion.p
                        key={guard.block ?? "sem_permissao"}
                        role="status"
                        initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="mb-2 flex items-start gap-2 rounded-md bg-wa-in px-3 py-2 text-xs text-wa-muted"
                        data-block={guard.block ?? "sem_permissao"}
                    >
                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1">{guard.message ?? "Você não tem permissão para responder conversas."}</span>
                        {guard.block === "numero_desconectado" && props.reconnectHref && (
                            <Link href={props.reconnectHref} className="shrink-0 font-medium text-primary underline-offset-2 hover:underline">
                                Reconectar
                            </Link>
                        )}
                    </motion.p>
                )}
            </AnimatePresence>
            {!blocked && replyBar}
            {recorder?.error && (
                <p role="alert" className="mb-2 rounded-md bg-danger px-3 py-2 text-xs text-danger">
                    {recorder.error}
                </p>
            )}
            <form onSubmit={submit} className="flex items-end gap-1" noValidate>
                {offerTemplate && props.onTemplate && (
                    <Button type="button" variant="outline" size="sm" className="mr-1 h-10" onClick={props.onTemplate}>
                        <FileText aria-hidden /> Enviar template
                    </Button>
                )}
                <AnimatePresence mode="wait" initial={false}>
                    {recording && recorder ? (
                        <VoiceRecorderBar key="recording" elapsed={recorder.elapsed} analyser={recorder.analyser} onCancel={recorder.cancel} onSend={() => onVoiceSend?.()} />
                    ) : (
                        <motion.div key="text" className="flex flex-1 items-end gap-1" initial={false} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            {onFiles && <AttachMenu disabled={blocked} onFiles={onFiles} onContact={() => props.onContact?.()} onLocation={() => props.onLocation?.()} onInteractive={() => props.onInteractive?.()} onTemplate={props.onTemplate} />}
                            <EmojiPickerPopover
                                onSelect={insertEmoji}
                                trigger={
                                    <button type="button" className={ICON_BUTTON} disabled={blocked} aria-label="Emojis">
                                        <Smile className="h-6 w-6" aria-hidden />
                                    </button>
                                }
                            />
                            <textarea
                                {...textField}
                                ref={(node) => {
                                    registerRef(node)
                                    textarea.current = node
                                }}
                                rows={1}
                                disabled={blocked}
                                aria-label="Mensagem"
                                placeholder={blocked ? "Envio de texto bloqueado" : "Digite uma mensagem"}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter" && !event.shiftKey) {
                                        event.preventDefault()
                                        void submit()
                                    }
                                }}
                                onPaste={(event) => {
                                    const files = Array.from(event.clipboardData?.files ?? [])
                                    if (files.length && onFiles && !blocked) {
                                        event.preventDefault()
                                        onFiles(files, "media")
                                    }
                                }}
                                className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border-0 bg-wa-in px-3 py-2.5 text-sm text-wa-text outline-none placeholder:text-wa-muted focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60"
                            />
                            {recorder && !texto.trim() ? (
                                <button type="button" className={ICON_BUTTON} disabled={blocked || recorder.status === "requesting"} onClick={() => void recorder.start()} aria-label="Gravar mensagem de voz">
                                    <Mic className="h-6 w-6" aria-hidden />
                                </button>
                            ) : (
                                <Button type="submit" size="icon" className="h-10 w-10 rounded-full" disabled={blocked || !texto.trim() || Boolean(tooLong)} aria-label="Enviar mensagem">
                                    <SendHorizontal aria-hidden />
                                </Button>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </form>
            {tooLong && <p className="mt-1 text-xs text-danger">{tooLong}</p>}
        </div>
    )
}
