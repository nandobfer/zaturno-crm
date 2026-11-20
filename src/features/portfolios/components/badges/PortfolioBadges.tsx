"use client"

import { Hourglass, UserRoundCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import type { CoverageBadgeDto } from "../../types"
import { coverageBadgeLabel } from "../../utils/coverage"
import { returnBadgeLabel } from "../../utils/return-rule"
import { saleTrialBadgeLabel } from "../../utils/sale-trial"

/** Selo compacto com ícone da carteira (também usado pelos motivos do "Quem atender hoje", issue #90). */
export const PORTFOLIO_BADGE = "inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[11px] font-medium"

/** "Provisório: {nome} até dd/mm" (cobertura temporária ativa do dono, issue #88). */
export function CoverageBadge({ cobertura, className }: { cobertura: CoverageBadgeDto; className?: string }) {
    const label = coverageBadgeLabel(cobertura.provisorioNome, cobertura.fim)
    return (
        <span className={cn(PORTFOLIO_BADGE, "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-300", className)} title={label}>
            <UserRoundCheck className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
        </span>
    )
}

/** "Volta ao Bolsão em {n} dias" (dentro da janela de aviso, issue #88). */
export function ReturnBadge({ dias, className }: { dias: number; className?: string }) {
    const label = returnBadgeLabel(dias)
    return (
        <span className={cn(PORTFOLIO_BADGE, "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-400", className)} title={label}>
            <Hourglass className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
        </span>
    )
}

/** "Sem venda: volta ao Bolsão em {n} dias" (Prazo para vender cliente do Bolsão, issue #245). */
export function SaleTrialBadge({ dias, className }: { dias: number; className?: string }) {
    const label = saleTrialBadgeLabel(dias)
    return (
        <span className={cn(PORTFOLIO_BADGE, "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-400", className)} title={label}>
            <Hourglass className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
        </span>
    )
}

const hasDays = (value: number | null | undefined): value is number => value !== null && value !== undefined

/** Os selos da movimentação da carteira, quando valem. */
export function PortfolioMovementBadges({ cobertura, voltaAoBolsaoEm, semVendaVoltaEm }: { cobertura?: CoverageBadgeDto | null; voltaAoBolsaoEm?: number | null; semVendaVoltaEm?: number | null }) {
    if (!cobertura && !hasDays(voltaAoBolsaoEm) && !hasDays(semVendaVoltaEm)) return null
    return (
        <>
            {cobertura && <CoverageBadge cobertura={cobertura} />}
            {hasDays(semVendaVoltaEm) && <SaleTrialBadge dias={semVendaVoltaEm} />}
            {hasDays(voltaAoBolsaoEm) && <ReturnBadge dias={voltaAoBolsaoEm} />}
        </>
    )
}
