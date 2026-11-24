"use client"

import { format, isToday, isYesterday } from "date-fns"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { BellOff, Check, Inbox, UserX } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatPhone } from "@/features/clients/utils/phone"
import type { ConversationListItemDto } from "../types"
import { BOLSAO_MOTIVO_LABELS } from "../utils/bolsao"
import { ContactAvatar } from "./ContactAvatar"
import { PreviewIcon } from "./PreviewIcon"
import { UnreadBadge } from "./UnreadBadge"
import { ConversationNumberBadge } from "./ConversationNumberBadge"
import { AgentBadge } from "@/features/sales-agent/components/conversation/AgentBadge"

/** Horário da lista no padrão do WhatsApp: hora (hoje), "Ontem" ou dd/mm/aaaa. */
export function listTime(value: string | null): string {
    if (!value) return ""
    const date = new Date(value)
    if (isToday(date)) return format(date, "HH:mm")
    if (isYesterday(date)) return "Ontem"
    return format(date, "dd/MM/yyyy")
}

interface ConversationListItemProps {
    conversation: ConversationListItemDto
    active: boolean
    onSelect: (id: string) => void
    /** Modo "Selecionar": o clique marca/desmarca a conversa em vez de abri-la. */
    selection?: { checked: boolean; onToggle: (id: string) => void } | null
}

/** Item da lista: nome, horário, prévia, não lidas e marcas do número de WhatsApp, responsável, opt-out e não identificado. */
export function ConversationListItem({ conversation, active, onSelect, selection }: ConversationListItemProps) {
    const reduceMotion = useReducedMotion()
    const unread = conversation.naoLidas > 0
    // Não lida do responsável (não de quem olha): sem destaque, contador em cinza com o nome.
    const highlight = unread && !conversation.naoLidasDoResponsavel
    const title = conversation.naoIdentificado && conversation.celular ? `${conversation.nome} · ${formatPhone(conversation.celular)}` : conversation.nome
    const checked = Boolean(selection?.checked)
    return (
        <button
            type="button"
            onClick={() => (selection ? selection.onToggle(conversation.id) : onSelect(conversation.id))}
            role={selection ? "checkbox" : undefined}
            aria-checked={selection ? checked : undefined}
            aria-label={selection ? `Selecionar conversa com ${conversation.nome}` : undefined}
            aria-current={active && !selection ? "true" : undefined}
            data-sem-responsavel={conversation.responsavelId ? undefined : ""}
            className={cn(
                "flex w-full items-center gap-3 border-b border-wa-border px-3 py-2.5 text-left transition-colors hover:bg-wa-panel",
                active && !selection && "bg-wa-panel shadow-[inset_3px_0_0_var(--color-primary)]",
                checked && "bg-primary/5",
            )}
        >
            <AnimatePresence initial={false}>
                {selection && (
                    <motion.span
                        key="check"
                        aria-hidden
                        initial={{ opacity: 0, width: 0, marginRight: -12 }}
                        animate={{ opacity: 1, width: 18, marginRight: 0 }}
                        exit={{ opacity: 0, width: 0, marginRight: -12 }}
                        transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
                        className="flex shrink-0 items-center overflow-hidden"
                    >
                        <span
                            data-checked={checked || undefined}
                            className={cn("flex h-[18px] w-[18px] items-center justify-center rounded border transition-colors", checked ? "border-primary bg-primary text-primary-foreground" : "border-wa-muted bg-transparent")}
                        >
                            <AnimatePresence initial={false}>
                                {checked && (
                                    <motion.span key="tick" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: reduceMotion ? 0 : 0.12 }}>
                                        <Check className="h-3 w-3" strokeWidth={3} />
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </span>
                    </motion.span>
                )}
            </AnimatePresence>
            <ContactAvatar name={conversation.nome} className="h-11 w-11" />
            <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("truncate text-sm text-wa-text", highlight && "font-semibold")}>{title}</span>
                    <span className={cn("shrink-0 text-[11px] tabular-nums", highlight ? "font-semibold text-primary" : "text-wa-muted")}>{listTime(conversation.ultimaMensagemEm)}</span>
                </span>
                {conversation.razaoSocial && conversation.razaoSocial !== conversation.nome && <span className="block truncate text-[11px] text-wa-muted">{conversation.razaoSocial}</span>}
                <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 text-xs text-wa-muted">
                        <PreviewIcon kind={conversation.previaTipo ?? null} />
                        <span className="truncate">{conversation.previa || "Sem mensagens"}</span>
                    </span>
                    {unread && <UnreadBadge total={conversation.naoLidas} ownerName={conversation.naoLidasDoResponsavel ? (conversation.responsavelNome ?? "responsável") : null} />}
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                    <ConversationNumberBadge numero={conversation.numero} />
                    {conversation.agente && <AgentBadge status={conversation.agente} />}
                    {conversation.agente === "atendendo" ? null : conversation.bolsao ? (
                        <span data-bolsao="" className="inline-flex items-center gap-0.5 rounded bg-discovery px-1.5 py-0.5 text-[10px] font-semibold text-discovery">
                            <Inbox className="h-2.5 w-2.5" aria-hidden /> Bolsão
                            {conversation.bolsaoMotivo && conversation.bolsaoMotivo !== "nao_identificado" && ` · ${BOLSAO_MOTIVO_LABELS[conversation.bolsaoMotivo]}`}
                        </span>
                    ) : (
                        !conversation.responsavelId && <span className="rounded bg-warning px-1.5 py-0.5 text-[10px] font-semibold text-warning">Sem responsável</span>
                    )}
                    {conversation.optOut && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                            <BellOff className="h-2.5 w-2.5" aria-hidden /> Opt-out
                        </span>
                    )}
                    {conversation.naoIdentificado && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            <UserX className="h-2.5 w-2.5" aria-hidden /> Não identificado
                        </span>
                    )}
                </span>
            </span>
        </button>
    )
}
