"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ExternalLink, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { StatusBadge, type StatusTone } from "@/components/crm/status-badge"
import type { QuoteDto, QuoteSendDto } from "../../types"

export interface QuoteSendsHandlers {
    onOpenSendPdf: (send: QuoteSendDto) => void
    onResend: (send: QuoteSendDto) => void
}

const STATUS: Record<QuoteSendDto["status"], { label: string; tone: StatusTone }> = {
    enviando: { label: "Enviando", tone: "neutral" },
    enviada: { label: "Enviada", tone: "info" },
    entregue: { label: "Entregue", tone: "info" },
    lida: { label: "Lida", tone: "success" },
    falha: { label: "Falhou", tone: "danger" },
}

const when = (value: string) => format(new Date(value), "dd/MM/yyyy HH:mm", { locale: ptBR })

/** Envios diretos da cotação (RN-048): para quem, quando, situação, o PDF enviado e "Reenviar" na falha. */
export function QuoteSends({ quote, canResend, handlers }: { quote: QuoteDto; canResend: boolean; handlers: QuoteSendsHandlers }) {
    if (quote.envios.length === 0) return null
    const ordered = [...quote.envios].reverse()
    return (
        <ul className="space-y-1 rounded-md bg-muted/40 p-2 text-xs" aria-label={`Envios da cotação ${quote.codigo ?? ""}`}>
            {ordered.map((send) => {
                const status = STATUS[send.status]
                return (
                    <li key={send.id} className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">
                            {send.contatoNome} · {when(send.em)}
                            {send.userNome ? ` · por ${send.userNome}` : ""}
                            {send.validaAte ? ` · válida até ${format(new Date(send.validaAte), "dd/MM/yyyy", { locale: ptBR })}` : ""}
                        </span>
                        <Button size="sm" variant="ghost" className="h-6 px-1.5" aria-label={`Abrir o PDF enviado para ${send.contatoNome}`} onClick={() => handlers.onOpenSendPdf(send)}>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </Button>
                        {canResend && send.status === "falha" && (
                            <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => handlers.onResend(send)}>
                                <RotateCw className="mr-1 h-3 w-3" aria-hidden /> Reenviar
                            </Button>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
