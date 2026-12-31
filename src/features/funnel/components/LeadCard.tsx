"use client"

import type { HTMLAttributes } from "react"
import { motion } from "framer-motion"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import type { CompanyMemberOption } from "@/features/companies/hooks/useCompanyDirectory"
import type { LeadCardDto } from "../types"
import { InterestFlames } from "@/components/crm/interest-flames"
import { PurchaseTags } from "@/features/clients/components/PurchaseTags"
import { KANBAN_CARD_CLASS } from "./board-layout"
import { OriginBadge } from "@/features/marketing/components/journey/OriginBadge"
import { AgentQuoteBadge, canBeDisqualified, DisqualifiedBadge, LeadMoreActions } from "./LeadBadges"
import { LeadCardCustomFields } from "./card/LeadCardCustomFields"
import { LeadCardFooter } from "./card/LeadCardFooter"
import { LeadCardCampaign, LeadCardIdentity } from "./card/LeadCardIdentity"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export interface LeadCardActions {
    members: CompanyMemberOption[]
    canAssign: boolean
    canSelect: boolean
    canMarkLost: boolean
    selected: boolean
    onToggleSelect: () => void
    onAssign: (id: string | null, nome: string | null) => void
    onOpen: () => void
    onOpenChat: () => void
    onMarkLost: () => void
    /** Desqualificar lead do Agente Garimpeiro (ZC-50); ausente sem permissão. */
    onDisqualify?: () => void
}

interface LeadCardViewProps {
    card: LeadCardDto
    actions?: LeadCardActions
    dragging?: boolean
    handleProps?: HTMLAttributes<HTMLDivElement>
}

/**
 * Card do funil (ZC-46), em faixas que somem quando não há dado: nome; documento, cidade/UF e telefone
 * do contato principal (sem cliente: selo e celular do contato); interesse e tags de compra; campanha de
 * origem (com a marca de encerrada); campos personalizados com o uso "Card do funil"; cotação (a partir
 * de Venda quente); responsável, última mensagem com a janela de 24 h e acesso à conversa. Sem
 * responsável → destaque próprio na borda.
 */
export function LeadCardView({ card, actions, dragging, handleProps }: LeadCardViewProps) {
    const semResponsavel = !card.responsavelId
    return (
        <div
            {...handleProps}
            role="button"
            tabIndex={0}
            aria-label={card.semCliente ? `Abrir lead sem cliente ${card.razaoSocial}` : `Abrir ficha de ${card.razaoSocial}`}
            data-sem-responsavel={semResponsavel || undefined}
            onClick={actions?.onOpen}
            onKeyDown={(event) => {
                if (event.key === "Enter") actions?.onOpen()
                handleProps?.onKeyDown?.(event)
            }}
            className={cn(
                KANBAN_CARD_CLASS,
                "group cursor-grab select-none rounded-md border bg-card p-3 shadow-xs transition-[border-color,box-shadow] hover:border-primary hover:shadow-md focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary active:cursor-grabbing",
                semResponsavel && "border-l-[3px] border-l-amber-500",
                dragging && "cursor-grabbing shadow-lg ring-1 ring-primary/40",
            )}
        >
            <div className="flex items-start gap-1.5">
                {actions?.canSelect && (
                    <span onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} className="pt-0.5">
                        <Checkbox checked={actions.selected} onCheckedChange={actions.onToggleSelect} aria-label={`Selecionar ${card.razaoSocial}`} />
                    </span>
                )}
                <h4 className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-[1.3] transition-colors group-hover:text-primary" title={card.razaoSocial}>
                    {card.razaoSocial}
                </h4>
                {actions && <LeadMoreActions etapa={card.etapa} canMarkLost={actions.canMarkLost} onMarkLost={actions.onMarkLost} onDisqualify={canBeDisqualified(card) ? actions.onDisqualify : undefined} />}
            </div>
            <LeadCardIdentity card={card} />
            {card.garimpagem?.desqualificacao && <DisqualifiedBadge texto={card.garimpagem.desqualificacao.texto} />}
            <div className="flex flex-wrap items-center gap-1.5">
                <InterestFlames value={card.interesse} />
                <PurchaseTags tags={card.tags ?? []} max={2} />
            </div>
            <LeadCardCampaign card={card} />
            {card.origemMarketing && <OriginBadge origin={card.origemMarketing} />}
            <LeadCardCustomFields card={card} />
            {card.valorCotacao !== null && (
                <div className="flex items-center justify-between gap-1 rounded border border-emerald-200 bg-emerald-50/50 px-2 py-1 font-mono tabular-nums dark:border-emerald-900 dark:bg-emerald-950/30">
                    <span className="flex items-center gap-1 font-sans text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        Cotação
                        {card.cotacaoDoAgente && <AgentQuoteBadge />}
                    </span>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{brl(card.valorCotacao)}</span>
                </div>
            )}
            <LeadCardFooter card={card} actions={actions} />
        </div>
    )
}

interface SortableLeadCardProps {
    card: LeadCardDto
    actions: LeadCardActions
    disabled: boolean
}

/** Card arrastável (dnd-kit `useSortable`) com entrada/saída e reposição animadas (Framer Motion). */
export function SortableLeadCard({ card, actions, disabled }: SortableLeadCardProps) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, data: { etapa: card.etapa }, disabled })
    return (
        <motion.div
            ref={setNodeRef}
            layout={isDragging ? false : "position"}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            style={{ transform: CSS.Transform.toString(transform), transition: isDragging ? undefined : transition, zIndex: isDragging ? 30 : undefined }}
            className={cn(isDragging && "opacity-0")}
            data-testid={`lead-card-${card.id}`}
        >
            <LeadCardView card={card} actions={actions} handleProps={{ ...attributes, ...listeners } as HTMLAttributes<HTMLDivElement>} />
        </motion.div>
    )
}
