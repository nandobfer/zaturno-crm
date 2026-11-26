"use client"

import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { useSendAttachments, type AttachmentDraft } from "../hooks/useSendAttachments"
import { newTempId, useSendTemplate, useTemplateShortcuts } from "../hooks/useSendTemplate"
import { TemplatePickerDialog } from "./templates/TemplatePickerDialog"
import { useVoiceRecorder } from "../hooks/useVoiceRecorder"
import type { SendMessageInput } from "../schemas"
import type { MessageDto, QuotedMessageDto } from "../types"
import { draftsFromFiles, type AttachKind } from "../utils/attachments"
import type { ComposerGuardResult } from "../utils/composer-guards"
import { validateMediaFile } from "../utils/media-rules"
import { AttachmentPreviewDialog } from "./composer/AttachmentPreviewDialog"
import { ChatDropzone } from "./composer/ChatDropzone"
import { ContactShareDialog } from "./composer/ContactShareDialog"
import { InteractiveMessageDialog } from "./composer/InteractiveMessageDialog"
import { LocationDialog } from "./composer/LocationDialog"
import { quotedFromMessage, ReplyBar } from "./composer/ReplyBar"
import { Composer } from "./Composer"

interface ConversationWorkspaceProps {
    conversationId: string
    clientId: string | null
    contactName: string
    clientName: string | null
    guard: ComposerGuardResult
    canReply: boolean
    canSendTemplate: boolean
    replyTo: MessageDto | null
    onCancelReply: () => void
    /** Envio de qualquer tipo que não seja arquivo (texto, localização, contato, interativas). */
    onSend: (input: SendMessageInput, citada: QuotedMessageDto | null) => void
    /** A linha do tempo (recebe a área de soltar arquivos). */
    children: ReactNode
    attachments: ReturnType<typeof useSendAttachments>
    /** WhatsApp Web desconectado: atalho para reconectar (só para quem gerencia as instâncias). */
    reconnectHref?: string | null
}

/**
 * Linha do tempo + compositor + fluxos de envio: anexos (prévia antes de enviar), mensagem de
 * voz, contato, localização e interativas. Toda mensagem leva a citação ativa e a limpa.
 */
export function ConversationWorkspace(props: ConversationWorkspaceProps) {
    const { clientId, contactName, guard, canReply, replyTo, onCancelReply, onSend, attachments } = props
    const [drafts, setDrafts] = useState<AttachmentDraft[]>([])
    const [dialog, setDialog] = useState<"contact" | "location" | "interactive" | "template" | null>(null)
    const recorder = useVoiceRecorder()
    const sendTemplate = useSendTemplate(props.conversationId)
    const shortcuts = useTemplateShortcuts(contactName, props.clientName)
    const blocked = !guard.canSendText || !canReply

    const quote = () => (replyTo ? { responderA: replyTo.id, citada: quotedFromMessage(replyTo) } : { responderA: undefined, citada: null })

    const addFiles = (files: File[], kind: AttachKind = "media") => {
        if (blocked) return
        const { drafts: next, errors } = draftsFromFiles(files, kind, drafts.length)
        errors.forEach((message) => toast.error(message))
        if (next.length) setDrafts((current) => [...current, ...next])
    }

    const send = (input: SendMessageInput) => {
        const { responderA, citada } = quote()
        onSend(responderA ? { ...input, responderA } : input, citada)
        onCancelReply()
    }

    const sendDrafts = () => {
        const { responderA, citada } = quote()
        void attachments.send(drafts, { responderA, citada })
        setDrafts([])
        onCancelReply()
    }

    const sendVoice = async () => {
        const recording = await recorder.stop()
        if (!recording) return toast.error("Não foi possível gravar o áudio. Tente novamente.")
        const check = validateMediaFile({ mimeType: recording.file.type, fileName: recording.file.name, size: recording.file.size }, "audio")
        if (!check.ok) return toast.error(check.message)
        const { responderA, citada } = quote()
        void attachments.send([{ id: recording.file.name, file: recording.file, mediaType: "audio", mimeType: check.mimeType, voz: true, duracaoSegundos: recording.durationSeconds }], { responderA, citada })
        onCancelReply()
    }

    return (
        <>
            <ChatDropzone disabled={blocked} onFiles={(files) => addFiles(files)}>
                {props.children}
            </ChatDropzone>
            <Composer
                guard={guard}
                canReply={canReply}
                canSendTemplate={props.canSendTemplate}
                onSend={(texto) => send({ tipo: "text", texto })}
                onFiles={addFiles}
                onContact={() => setDialog("contact")}
                onLocation={() => setDialog("location")}
                onInteractive={() => setDialog("interactive")}
                onTemplate={props.canSendTemplate && guard.canSendTemplate ? () => setDialog("template") : undefined}
                recorder={recorder}
                onVoiceSend={() => void sendVoice()}
                replyBar={<ReplyBar replyTo={replyTo} contactName={contactName} onCancel={onCancelReply} />}
                reconnectHref={props.reconnectHref}
            />
            <AttachmentPreviewDialog drafts={drafts} onChange={setDrafts} onAddFiles={(files) => addFiles(files)} onSend={sendDrafts} onCancel={() => setDrafts([])} />
            <ContactShareDialog open={dialog === "contact"} onOpenChange={(open) => setDialog(open ? "contact" : null)} clientId={clientId} onSend={send} />
            <LocationDialog open={dialog === "location"} onOpenChange={(open) => setDialog(open ? "location" : null)} onSend={send} />
            <TemplatePickerDialog
                open={dialog === "template"}
                onOpenChange={(open) => setDialog(open ? "template" : null)}
                conversationId={props.conversationId}
                shortcuts={shortcuts}
                submitting={sendTemplate.isPending}
                onSubmit={(draft) => {
                    const { responderA, citada } = quote()
                    sendTemplate.mutate({ draft, responderA, citada, tempId: newTempId() })
                    onCancelReply()
                }}
            />
            <InteractiveMessageDialog open={dialog === "interactive"} onOpenChange={(open) => setDialog(open ? "interactive" : null)} onSend={send} />
        </>
    )
}
