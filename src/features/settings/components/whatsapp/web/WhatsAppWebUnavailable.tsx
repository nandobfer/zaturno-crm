"use client"

import { CloudOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { WHATSAPP_WEB_UNAVAILABLE_MESSAGE } from "@/features/whatsapp/evolution/constants"

/**
 * Servidor do WhatsApp Web não configurado ou fora do ar (ZC-47): criar e conectar ficam bloqueados; as instâncias que
 * já existem continuam listadas. O detalhe técnico fica só no log do servidor.
 */
export function WhatsAppWebUnavailable({ onRetry, retrying }: { onRetry: () => void; retrying?: boolean }) {
    return (
        <div role="status" data-testid="whatsapp-web-unavailable" className="flex flex-wrap items-center gap-2 rounded-md border border-warning bg-warning/10 px-3 py-2 text-sm">
            <CloudOff className="h-4 w-4 shrink-0 text-warning" aria-hidden />
            <p className="min-w-0 flex-1">{WHATSAPP_WEB_UNAVAILABLE_MESSAGE}</p>
            <Button size="sm" variant="outline" onClick={onRetry} disabled={retrying}>
                Tentar novamente
            </Button>
        </div>
    )
}
