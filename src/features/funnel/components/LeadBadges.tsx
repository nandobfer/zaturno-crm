"use client"

import { Ban, Bot, CalendarOff, MessageSquare, MoreHorizontal, UserX } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { isOpenStage } from "../board"
import type { LeadStage } from "../constants"

/** Selos e ações do lead compartilhados pelo card do kanban e pela linha da visão Lista. */

const stop = { onClick: (event: React.MouseEvent) => event.stopPropagation(), onPointerDown: (event: React.PointerEvent) => event.stopPropagation() }

export function NoClientBadge({ className }: { className?: string }) {
    return (
        <span
            className={cn("inline-flex items-center gap-1 rounded border border-dashed border-amber-400 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/30 dark:text-amber-300", className)}
            title="Contato ainda sem cliente cadastrado. Vincule ou cadastre o cliente."
        >
            <UserX className="h-3 w-3 shrink-0" aria-hidden /> Sem cliente
        </span>
    )
}

export function ClosedCampaignBadge({ className }: { className?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-1 rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground", className)} title="A campanha de origem já terminou: a oferta pode não valer mais.">
            <CalendarOff className="h-3 w-3 shrink-0" aria-hidden /> Campanha encerrada
        </span>
    )
}

export function AgentQuoteBadge() {
    return (
        <span className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1 text-[10px] text-sky-800 dark:bg-sky-950/60 dark:text-sky-200" title="Montada pelo agente">
            <Bot className="h-2.5 w-2.5" aria-hidden /> Agente
        </span>
    )
}

/** Botão da conversa no Atendimento (desligado quando não há conversa). */
export function LeadChatButton({ conversationId, onOpenChat }: { conversationId: string | null; onOpenChat?: () => void }) {
    if (!conversationId) {
        return (
            <span className="shrink-0 cursor-not-allowed rounded border bg-muted p-1.5 text-muted-foreground" title="Sem conversa com este cliente." aria-label="Sem conversa aberta">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden />
            </span>
        )
    }
    return (
        <button
            type="button"
            onPointerDown={stop.onPointerDown}
            onClick={(event) => {
                event.stopPropagation()
                onOpenChat?.()
            }}
            className="shrink-0 rounded bg-primary p-1.5 text-primary-foreground transition-colors hover:bg-primary/90"
            aria-label="Abrir conversa no Atendimento"
            title="Abrir conversa no Atendimento"
        >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden />
        </button>
    )
}

/** Motivo da desqualificação de um lead do Agente Garimpeiro (card, linha e ficha). */
export function DisqualifiedBadge({ texto, className }: { texto: string; className?: string }) {
    return (
        <span className={cn("inline-flex max-w-full items-center gap-1 rounded border border-danger/40 bg-danger/5 px-1.5 py-0.5 text-[10px] text-danger", className)} title={`Desqualificado: ${texto}`} data-testid="disqualified-badge">
            <Ban className="h-3 w-3 shrink-0" aria-hidden /> <span className="truncate">{texto}</span>
        </span>
    )
}

/** Lead do Agente Garimpeiro (ZC-50) que ainda pode ser desqualificado. */
export const canBeDisqualified = (lead: { garimpagem?: { desqualificacao: unknown } | null }) => Boolean(lead.garimpagem && !lead.garimpagem.desqualificacao)

/** Menu "Mais ações": Marcar como perdido (leads em andamento) e Desqualificar (leads do Agente Garimpeiro). */
export function LeadMoreActions({
    etapa,
    canMarkLost,
    onMarkLost,
    onDisqualify,
}: {
    etapa: LeadStage
    canMarkLost: boolean
    onMarkLost: () => void
    /** Presente só quando o lead é garimpado, não desqualificado e a pessoa pode desqualificar. */
    onDisqualify?: () => void
}) {
    const lost = canMarkLost && isOpenStage(etapa)
    if (!lost && !onDisqualify) return null
    return (
        <span {...stop}>
            <DropdownMenu>
                <DropdownMenuTrigger className="rounded p-0.5 text-muted-foreground hover:bg-muted" aria-label="Mais ações">
                    <MoreHorizontal className="h-3.5 w-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    {lost && <DropdownMenuItem onSelect={onMarkLost}>Marcar como perdido</DropdownMenuItem>}
                    {onDisqualify && <DropdownMenuItem onSelect={onDisqualify}>Desqualificar</DropdownMenuItem>}
                </DropdownMenuContent>
            </DropdownMenu>
        </span>
    )
}
