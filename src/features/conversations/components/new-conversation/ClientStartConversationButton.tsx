"use client"

import { useState } from "react"
import { MessageCirclePlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toFlowClient } from "../../hooks/useNewConversationFlow"
import { NewConversationDialog } from "./NewConversationDialog"

type ClientForStart = Parameters<typeof toFlowClient>[0]

/** "Iniciar conversa" na ficha: a mesma Nova conversa, já na etapa Contato deste cliente. */
export function ClientStartConversationButton({ client }: { client: ClientForStart }) {
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
                <MessageCirclePlus aria-hidden /> Iniciar conversa
            </Button>
            <NewConversationDialog open={open} onOpenChange={setOpen} initialClient={toFlowClient(client)} />
        </>
    )
}
