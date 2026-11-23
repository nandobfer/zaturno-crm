"use client"

import Link from "next/link"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Alert } from "@/components/zaturno/alert"
import { formatAnnualPrice, formatMonthlyPrice, formatPlanPriceShort, isFreePlan } from "@/features/plans/utils/format-price"
import { SubscriptionActions } from "@/features/billing/components/SubscriptionActions"
import type { BillingStateDto } from "@/features/billing/types"
import { DISCONTINUED_TEXT } from "../constants"
import type { CompanyPlanOverviewDto } from "../types"
import { formatCycle, formatFullDate } from "../utils/format"

interface PlanSummaryCardProps {
    overview: CompanyPlanOverviewDto
    catalogHref: string
    canManage: boolean
    /** Cobrança da empresa (ZC-23); ausente enquanto carrega. */
    billing?: BillingStateDto
}

function priceText(overview: CompanyPlanOverviewDto): string {
    const plan = overview.plano
    if (!plan || isFreePlan(plan)) return "Grátis"
    return overview.cobranca === "anual" ? `${formatPlanPriceShort(plan.precoAnualMensal)}/mês (${formatPlanPriceShort(plan.precoAnualTotal)} por ano)` : formatMonthlyPrice(plan)
}

/**
 * Card do plano no Meu plano: nome, para quem serve, preço da cobrança, Mensal/Anual, ciclo atual e "Alterar plano". Com
 * assinatura (ZC-23), o ciclo atual e a próxima cobrança vêm dela, e entram "Cancelar assinatura"/"Manter assinatura" e
 * "Gerenciar pagamento".
 */
export function PlanSummaryCard({ overview, catalogHref, canManage, billing }: PlanSummaryCardProps) {
    const plan = overview.plano
    const sub = billing?.assinatura ?? null
    return (
        <Card
            title={plan?.nome ?? "Sem plano"}
            description={plan?.publico || undefined}
            actions={<Lozenge appearance="information">{overview.cobranca === "anual" ? "Anual" : "Mensal"}</Lozenge>}
            footer={
                canManage ? (
                    <div className="flex flex-wrap items-center gap-100">
                        <Button asChild appearance="primary">
                            <Link href={catalogHref}>Alterar plano</Link>
                        </Button>
                        {billing && sub && <SubscriptionActions billing={billing} subscription={sub} planName={plan?.nome ?? sub.planoNome} />}
                    </div>
                ) : undefined
            }
            data-testid="plan-summary"
        >
            <div className="flex flex-col gap-050">
                <span className="text-heading-medium text-default">{priceText(overview)}</span>
                {plan && !isFreePlan(plan) && overview.cobranca === "mensal" && <span className="text-body-small text-subtle">{formatAnnualPrice(plan)}</span>}
                <span className="text-body-small text-subtle">
                    Ciclo atual: {sub ? formatCycle({ inicio: sub.periodoInicio, fim: sub.periodoFim }) : formatCycle(overview.ciclo)}
                </span>
                {billing && (
                    <span className="text-body-small text-subtle" data-testid="plan-next-charge">
                        {sub ? (sub.proximaCobranca && !sub.cancelamentoAgendadoPara ? `Próxima cobrança: ${formatFullDate(sub.proximaCobranca)}` : "Sem próxima cobrança") : "Sem assinatura"}
                    </span>
                )}
            </div>
            {overview.descontinuadoAte && (
                <Alert appearance="warning" title="Plano descontinuado">
                    {DISCONTINUED_TEXT(formatFullDate(overview.descontinuadoAte))}
                </Alert>
            )}
        </Card>
    )
}
