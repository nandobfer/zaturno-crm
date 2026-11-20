"use client"

import { useState } from "react"
import { MessageSquarePlus } from "lucide-react"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { NewConversationDialog } from "./NewConversationDialog"

/** "Nova conversa" no cabeçalho da lista do Atendimento (visual WhatsApp). */
export function NewConversationButton() {
    const { can } = usePermissions()
    const [open, setOpen] = useState(false)
    if (!can("conversations.send_template") || !can("clients.view")) return null
    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                title="Nova conversa"
                aria-label="Nova conversa"
                className="shrink-0 rounded-full p-2 text-wa-icon transition-colors hover:bg-wa-panel"
            >
                <MessageSquarePlus className="h-5 w-5" aria-hidden />
            </button>
            <NewConversationDialog open={open} onOpenChange={setOpen} />
        </>
    )
}
