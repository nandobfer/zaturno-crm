"use client"

import type { Ref } from "react"
import Link from "next/link"
import { ArrowLeft, ArrowRightLeft, BellOff, KanbanSquare, Loader2, MoreVertical, PanelRightClose, PanelRightOpen, UserCheck, UserMinus, UserPlus } from "lucide-react"
import { cn } from "@/lib/utils"
import { CLIENT_PANEL_ID } from "./client-panel/ClientDockedPanel"
import { CHAT_HEADER_HEIGHT } from "./chat-layout"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { formatPhone } from "@/features/clients/utils/phone"
import type { ConversationDetailDto } from "../types"
import { BOLSAO_MOTIVO_LABELS } from "../utils/bolsao"
import { ContactAvatar } from "./ContactAvatar"
import { WindowBadge } from "./WindowBadge"
import { ConversationNumberBadge } from "./ConversationNumberBadge"
import { AgentHeaderControls } from "@/features/sales-agent/components/conversation/AgentHeaderControls"

interface ChatHeaderProps {
    slug: string
    conversation: ConversationDetailDto
    currentUserId: string | null
    canTake: boolean
    canOptOut: boolean
    /** `conversations.assign`: atribuir (sem responsável) ou transferir (com responsável). */
    canAssign: boolean
    pending: boolean
    onTake: () => void
    onRelease: () => void
    onAssign: () => void
    onOpenPanel: () => void
    /** Painel do cliente aberto: o botão do painel passa a fechá-lo. */
    panelOpen?: boolean
    onClosePanel?: () => void
    /** Botão do painel, para devolver o foco a ele quando o painel fecha. */
    panelButtonRef?: Ref<HTMLButtonElement>
    onOptOut: () => void
    onBack: () => void
}

/**
 * Cabeçalho da conversa: contato/cliente, selo do número de WhatsApp, janela de 24 h, assumir/devolver, painel do
 * cliente e navegação de ida e volta com o funil e a ficha.
 */
export function ChatHeader({ slug, conversation, currentUserId, canTake, canOptOut, canAssign, pending, onTake, onRelease, onAssign, onOpenPanel, panelOpen = false, onClosePanel, panelButtonRef, onOptOut, onBack }: ChatHeaderProps) {
    const togglePanel = panelOpen && onClosePanel ? onClosePanel : onOpenPanel
    const mine = Boolean(conversation.responsavelId && conversation.responsavelId === currentUserId)
    const assignLabel = conversation.responsavelId ? "Transferir" : "Atribuir"
    const AssignIcon = conversation.responsavelId ? ArrowRightLeft : UserPlus
    const phone = conversation.celular ? formatPhone(conversation.celular) : null
    return (
        <header className={cn(CHAT_HEADER_HEIGHT, "flex shrink-0 items-center gap-2 border-b border-wa-border bg-wa-panel px-3")}>
            <button type="button" onClick={onBack} className="rounded p-1 text-wa-icon hover:bg-black/5 md:hidden" aria-label="Voltar para a lista de conversas">
                <ArrowLeft className="h-5 w-5" />
            </button>
            <button type="button" onClick={onOpenPanel} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Abrir dados de ${conversation.nome}`} aria-expanded={panelOpen} aria-controls={CLIENT_PANEL_ID}>
                <ContactAvatar name={conversation.nome} />
                <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-wa-text">{conversation.nome}</span>
                    <span className="block truncate text-xs text-wa-muted">
                        {[conversation.razaoSocial && conversation.razaoSocial !== conversation.nome ? conversation.razaoSocial : null, phone].filter(Boolean).join(" · ") || "Sem telefone"}
                    </span>
                </span>
            </button>
            <ConversationNumberBadge numero={conversation.numero} focusable className="shrink-0" />
            <div className="hidden flex-col items-end gap-1 lg:flex">
                {/* ZC-47: no WhatsApp Web não há janela de 24 h. */}
                {conversation.numero?.canal !== "web" && <WindowBadge expiresAt={conversation.janelaExpiraEm} />}
                <span className="text-[11px] text-wa-muted">
                    {conversation.responsavelNome
                        ? `Responsável: ${mine ? "você" : conversation.responsavelNome}`
                        : conversation.bolsao
                          ? `No Bolsão${conversation.bolsaoMotivo ? ` · ${BOLSAO_MOTIVO_LABELS[conversation.bolsaoMotivo]}` : ""}`
                          : "Sem responsável"}
                </span>
            </div>
            <AgentHeaderControls conversationId={conversation.id} mine={mine} />
            {!conversation.responsavelId && canTake && (
                <Button size="sm" onClick={onTake} disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden /> : <UserCheck aria-hidden />} {conversation.bolsao ? "Assumir do Bolsão" : "Assumir"}
                </Button>
            )}
            {mine && (
                <Button size="sm" variant="outline" onClick={onRelease} disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden /> : <UserMinus aria-hidden />} Devolver
                </Button>
            )}
            {canAssign && (
                <Button size="sm" variant="outline" onClick={onAssign} disabled={pending} className="hidden sm:inline-flex">
                    <AssignIcon aria-hidden /> {assignLabel}
                </Button>
            )}
            <Button
                ref={panelButtonRef}
                size="icon"
                variant="ghost"
                onClick={togglePanel}
                aria-label={panelOpen ? "Fechar painel do cliente" : "Abrir painel do cliente"}
                aria-expanded={panelOpen}
                aria-controls={CLIENT_PANEL_ID}
                className="text-wa-icon"
            >
                {panelOpen ? <PanelRightClose /> : <PanelRightOpen />}
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="ghost" aria-label="Mais ações" className="text-wa-icon">
                        <MoreVertical />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    {canAssign && (
                        <>
                            <DropdownMenuItem onSelect={onAssign} disabled={pending}>
                                <AssignIcon className="h-4 w-4" aria-hidden /> {assignLabel} conversa
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                        </>
                    )}
                    <DropdownMenuItem asChild>
                        <Link href={`/${slug}/funil`}>
                            <KanbanSquare className="h-4 w-4" aria-hidden /> Voltar ao funil
                        </Link>
                    </DropdownMenuItem>
                    {conversation.clientId && (
                        <DropdownMenuItem asChild>
                            <Link href={`/${slug}/funil/${conversation.clientId}`}>
                                <UserCheck className="h-4 w-4" aria-hidden /> Abrir ficha do cliente
                            </Link>
                        </DropdownMenuItem>
                    )}
                    {canOptOut && conversation.clientId && !conversation.optOut && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={onOptOut} className="text-danger">
                                <BellOff className="h-4 w-4" aria-hidden /> Registrar opt-out
                            </DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>
        </header>
    )
}
