"use client"

import { useCreateAssistantSession } from "../../hooks/useAssistantSessions"
import { AssistantComposer } from "./AssistantComposer"
import { AssistantEmptyChat } from "./AssistantEmptyChat"

interface AssistantDraftChatProps {
    displayName: string
    slug: string | null
    onCreated: (sessionId: string, text: string) => void
    unavailableReason?: string | null
}

/** "Nova conversa" antes de existir (cópia do `OpexDraftChat`): a primeira mensagem cria a conversa e é enviada nela. */
export function AssistantDraftChat({ displayName, slug, onCreated, unavailableReason }: AssistantDraftChatProps) {
    const create = useCreateAssistantSession()
    const start = (text: string) => {
        if (create.isPending) return
        create.mutate(slug, { onSuccess: (session) => onCreated(session.id, text) })
    }
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <AssistantEmptyChat displayName={displayName} onPick={start} disabled={Boolean(unavailableReason) || create.isPending} />
            <AssistantComposer displayName={displayName} running={create.isPending} onSend={start} onStop={() => undefined} disabledReason={unavailableReason} />
        </div>
    )
}
