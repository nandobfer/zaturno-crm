"use client"

import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"

interface WebhookStatusRowProps {
    webhook: WhatsAppWebInstanceDto["webhook"]
    canRetry: boolean
    retrying?: boolean
    onRetry: () => void
}

/**
 * Registro automático do webhook da instância (feito na criação e repetido a cada conexão): sucesso discreto; falha com o
 * motivo e "Tentar novamente". A instância continua criada mesmo se o registro falhar.
 */
export function WebhookStatusRow({ webhook, canRetry, retrying, onRetry }: WebhookStatusRowProps) {
    if (webhook.registrado && !webhook.erro) {
        return (
            <p className="flex items-center gap-1.5 text-xs text-success" data-webhook="ok">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Recebimento de mensagens configurado.
            </p>
        )
    }
    return (
        <div role="alert" data-webhook="erro" className="flex flex-wrap items-center gap-2 rounded-md border border-warning bg-warning/10 px-3 py-2 text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden />
            <span className="min-w-0 flex-1">{webhook.erro ?? "Não foi possível registrar o recebimento de mensagens desta instância."}</span>
            {canRetry && (
                <Button size="sm" variant="outline" onClick={onRetry} disabled={retrying}>
                    {retrying ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />} Tentar novamente
                </Button>
            )}
        </div>
    )
}
