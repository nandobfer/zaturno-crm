"use client"

import type { ReactNode } from "react"
import { CalendarOff, FileText, MapPin, Megaphone, Phone } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { formatDocument } from "@/features/clients/utils/document"
import { formatPhone } from "@/features/clients/utils/phone"
import type { LeadCardDto } from "../../types"
import { NoClientBadge } from "../LeadBadges"

function Line({ icon: Icon, label, children, title }: { icon: LucideIcon; label: string; children: ReactNode; title?: string }) {
    return (
        <p className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground" title={title}>
            <Icon className="h-3 w-3 shrink-0 opacity-70" aria-label={label} />
            <span className="min-w-0 truncate">{children}</span>
        </p>
    )
}

/**
 * Identificação do card (ZC-46): documento, cidade/UF e telefone do contato principal do cliente; sem
 * cliente, o selo e o celular do contato. Cada linha some quando o dado não existe.
 */
export function LeadCardIdentity({ card }: { card: LeadCardDto }) {
    if (card.semCliente) {
        return (
            <div className="flex flex-wrap items-center gap-1.5">
                <NoClientBadge />
                {card.celular && <span className="font-mono text-[10px] text-muted-foreground">{formatPhone(card.celular)}</span>}
            </div>
        )
    }
    const place = [card.cidade, card.uf].filter(Boolean).join("/")
    if (!card.documento && !place && !card.telefone) return null
    return (
        <div className="space-y-0.5">
            {card.documento && (
                <Line icon={FileText} label="Documento">
                    <span className="font-mono">{formatDocument(card.documento)}</span>
                </Line>
            )}
            {place && (
                <Line icon={MapPin} label="Cidade">
                    {place}
                </Line>
            )}
            {card.telefone && (
                <Line icon={Phone} label="Telefone">
                    <span className="font-mono">{formatPhone(card.telefone)}</span>
                </Line>
            )}
        </div>
    )
}

/** Campanha de origem com a marca de encerrada na mesma linha. */
export function LeadCardCampaign({ card }: { card: LeadCardDto }) {
    if (!card.campanhaNome && !card.campanhaEncerrada) return null
    return (
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground" title={card.campanhaNome ?? undefined}>
            <Megaphone className="h-3 w-3 shrink-0 opacity-70" aria-label="Campanha de origem" />
            <span className="min-w-0 flex-1 truncate">{card.campanhaNome ?? "Campanha"}</span>
            {card.campanhaEncerrada && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-sm bg-muted px-1 text-[10px]" title="A campanha de origem já terminou: a oferta pode não valer mais.">
                    <CalendarOff className="h-2.5 w-2.5" aria-hidden /> Encerrada
                </span>
            )}
        </div>
    )
}
