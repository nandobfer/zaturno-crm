"use client"

import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Alert } from "@/components/zaturno/alert"
import { formatAnnualPrice, formatMonthlyPrice, formatPlanPriceShort, isFreePlan } from "@/features/plans/utils/format-price"
import { DISCONTINUED_TEXT } from "../constants"
import type { CompanyPlanOverviewDto } from "../types"
import { formatCycle, formatFullDate } from "../utils/format"

interface PlanSummaryCardProps {
    overview: CompanyPlanOverviewDto
    catalogHref: string
    canManage: boolean
}

function priceText(overview: CompanyPlanOverviewDto): string {
    const plan = overview.plano
    if (!plan || isFreePlan(plan)) return "Grátis"
    return overview.cobranca === "anual" ? `${formatPlanPriceShort(plan.precoAnualMensal)}/mês (${formatPlanPriceShort(plan.precoAnualTotal)} por ano)` : formatMonthlyPrice(plan)
}

/** Card do plano no Meu plano: nome, para quem serve, preço da cobrança, Mensal/Anual, ciclo atual e "Alterar plano". */
export function PlanSummaryCard({ overview, catalogHref, canManage }: PlanSummaryCardProps) {
    const plan = overview.plano
    return (
        <Card
            title={plan?.nome ?? "Sem plano"}
            description={plan?.publico || undefined}
            actions={<Lozenge appearance="information">{overview.cobranca === "anual" ? "Anual" : "Mensal"}</Lozenge>}
            footer={
                canManage ? (
                    <Button asChild appearance="primary">
                        <Link href={catalogHref}>Alterar plano</Link>
                    </Button>
                ) : undefined
            }
            data-testid="plan-summary"
        >
            <div className="flex flex-col gap-050">
                <span className="text-heading-medium text-default">{priceText(overview)}</span>
                {plan && !isFreePlan(plan) && overview.cobranca === "mensal" && <span className="text-body-small text-subtle">{formatAnnualPrice(plan)}</span>}
                <span className="text-body-small text-subtle">Ciclo atual: {formatCycle(overview.ciclo)}</span>
            </div>
            {overview.descontinuadoAte && (
                <Alert appearance="warning" title="Plano descontinuado">
                    {DISCONTINUED_TEXT(formatFullDate(overview.descontinuadoAte))}
                </Alert>
            )}
        </Card>
    )
}
