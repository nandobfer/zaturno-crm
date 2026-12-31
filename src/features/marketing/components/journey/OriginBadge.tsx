"use client"

import { CircleHelp, ClipboardList, FileImage, Globe, Leaf, Lock, Megaphone, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { ORIGIN_HINTS, type OriginClass } from "../../constants"
import type { LeadOriginBadgeDto } from "../../types"

const ICONS: Record<OriginClass, LucideIcon> = {
    anuncio_whatsapp: Megaphone,
    formulario_meta: ClipboardList,
    publicacao: FileImage,
    organica: Leaf,
    campanha_site: Globe,
    desconhecida: CircleHelp,
    nao_confirmada: CircleHelp,
    restrita: Lock,
    anunciante_nao_confirmado: Megaphone,
}

/** Selo da origem publicitária do lead (card, lista e ficha). Não confundir com a campanha interna do CRM. */
export function OriginBadge({ origin, className }: { origin: LeadOriginBadgeDto; className?: string }) {
    const Icon = ICONS[origin.classificacao]
    return (
        <span className={cn("inline-flex w-fit max-w-full items-center gap-1 rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground", className)} title={ORIGIN_HINTS[origin.classificacao]} data-testid="origin-badge">
            <Icon className="h-3 w-3 shrink-0" aria-hidden /> <span className="truncate">{origin.label}</span>
        </span>
    )
}
