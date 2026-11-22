import type { ReactNode } from "react"
import { Check } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import type { PublicPlanDto } from "@/features/plans/types"
import { formatAnnualPrice, formatMonthlyPrice, isFreePlan } from "@/features/plans/utils/format-price"
import { LANDING_FIXED_TEXT } from "../content"

interface LandingPlanCardProps {
    plan: PublicPlanDto
    featuredLabel: string
    /** Selo extra no topo (ex.: "Plano atual" na página de planos do app). */
    badge?: ReactNode
    /** Rodapé no lugar do selo "Em desenvolvimento" (ex.: botão desabilitado do plano atual no app). */
    footer?: ReactNode
}

/**
 * Card de um plano (página inicial e página de planos do app, ZC-12): nome, para quem serve, preço mensal e anual (ou
 * "Grátis") e os rótulos dos benefícios. A contratação ainda não existe: no lugar do botão, o selo "Em desenvolvimento"
 * (decisão do dono, ZC-9), sem controle que pareça funcionar.
 */
export function LandingPlanCard({ plan, featuredLabel, badge, footer }: LandingPlanCardProps) {
    const free = isFreePlan(plan)
    const featured = plan.destaque ? (
        <Lozenge appearance="success" isBold>
            {featuredLabel}
        </Lozenge>
    ) : null
    return (
        <Card
            title={plan.nome}
            headingLevel={3}
            description={plan.publico || undefined}
            actions={featured || badge ? <>{badge}{featured}</> : undefined}
            padding="lg"
            className={cn("h-full bg-surface-raised/80 backdrop-blur-sm", plan.destaque && "border-brand shadow-raised")}
            footer={footer ?? <Lozenge>{LANDING_FIXED_TEXT.inDevelopment}</Lozenge>}
            data-testid="landing-plan"
        >
            <div className="flex flex-col gap-050 text-default" data-testid="landing-plan-price">
                {free ? (
                    <span className="text-4xl font-bold tracking-tight">Grátis</span>
                ) : (
                    <>
                        <span className="text-4xl font-bold tracking-tight">{formatMonthlyPrice(plan)}</span>
                        <span className="text-body-small text-subtle">{formatAnnualPrice(plan)}</span>
                    </>
                )}
            </div>
            <ul className="flex flex-1 flex-col gap-100" aria-label={`O que o plano ${plan.nome} inclui`}>
                {plan.beneficios.map((beneficio) => (
                    <li key={beneficio.feature} className="flex items-start gap-100 text-body text-default">
                        <Check aria-hidden className="mt-025 size-icon-sm shrink-0 text-icon-brand" />
                        {beneficio.rotulo}
                    </li>
                ))}
            </ul>
        </Card>
    )
}
