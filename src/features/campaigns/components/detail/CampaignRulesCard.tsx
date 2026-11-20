"use client"

import { ClipboardList } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatPeriod } from "../../utils/period-format"

interface CampaignRulesCardProps {
    regras: string
    /** Título opcional (ex.: código e nome da campanha no atendimento). */
    campanha?: string
    periodo?: { inicio: string | null; fim: string | null } | null
    className?: string
}

/** Regras da campanha (texto livre), para consultar no detalhe e no atendimento sem sair da tela. */
export function CampaignRulesCard({ regras, campanha, periodo, className }: CampaignRulesCardProps) {
    if (!regras.trim()) return null
    const period = formatPeriod(periodo)
    return (
        <section aria-label="Regras da campanha" className={cn("space-y-2 rounded-md border bg-card p-4 shadow-sm", className)}>
            <h2 className="flex items-center gap-2 text-sm font-semibold">
                <ClipboardList className="h-4 w-4 text-primary" aria-hidden /> Regras da campanha
            </h2>
            {(campanha || period) && (
                <p className="text-xs text-muted-foreground">
                    {campanha}
                    {campanha && period && " · "}
                    {period}
                </p>
            )}
            <p className="whitespace-pre-line text-sm leading-relaxed">{regras}</p>
        </section>
    )
}
