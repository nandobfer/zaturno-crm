"use client"

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ClientPanelContent } from "./client-panel/ClientPanelContent"

interface ClientSidePanelProps {
    slug: string
    clientId: string | null
    /** Conversa aberta: memórias do contato registradas pelo Agente Vendedor. */
    conversationId?: string
    /** Contato da conversa aberta: destinatário já escolhido no envio de propostas (issue #218). */
    contactId?: string
    open: boolean
    onOpenChange: (open: boolean) => void
}

/**
 * Painel do cliente em modal lateral (`Sheet`), usado abaixo de 1024px. Na tela larga ele vira a
 * coluna ao lado da conversa (`ClientDockedPanel`, GO-DEV-900); o conteúdo é o mesmo.
 */
export function ClientSidePanel({ slug, clientId, conversationId, contactId, open, onOpenChange }: ClientSidePanelProps) {
    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
                <ClientPanelContent
                    slug={slug}
                    clientId={clientId}
                    conversationId={conversationId}
                    contactId={contactId}
                    open={open}
                    renderHeader={({ title, description }) => (
                        <SheetHeader>
                            <SheetTitle>{title}</SheetTitle>
                            <SheetDescription>{description}</SheetDescription>
                        </SheetHeader>
                    )}
                />
            </SheetContent>
        </Sheet>
    )
}
