import { Check } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import type { PublicPlanDto } from "@/features/plans/types"
import { formatPlanPrice, planPeriodSuffix } from "@/features/plans/utils/format-price"
import { LANDING_FIXED_TEXT } from "../content"

/**
 * Card de um plano: nome, para quem serve, preço com o período e benefícios. A contratação ainda não existe: no lugar
 * do botão, o selo "Em desenvolvimento" (decisão do dono, ZC-9), sem controle que pareça funcionar.
 */
export function LandingPlanCard({ plan, featuredLabel }: { plan: PublicPlanDto; featuredLabel: string }) {
    return (
        <Card
            title={plan.nome}
            headingLevel={3}
            description={plan.publico || undefined}
            actions={plan.destaque ? <Lozenge appearance="success" isBold>{featuredLabel}</Lozenge> : undefined}
            padding="lg"
            className={cn("h-full bg-surface-raised/80 backdrop-blur-sm", plan.destaque && "border-brand shadow-raised")}
            footer={<Lozenge>{LANDING_FIXED_TEXT.inDevelopment}</Lozenge>}
            data-testid="landing-plan"
        >
            <p className="flex items-baseline gap-050 text-default">
                <span className="text-4xl font-bold tracking-tight">{formatPlanPrice(plan.preco)}</span>
                <span className="text-body text-subtle">{planPeriodSuffix(plan.periodo)}</span>
            </p>
            <ul className="flex flex-1 flex-col gap-100" aria-label={`O que o plano ${plan.nome} inclui`}>
                {plan.beneficios.map((beneficio) => (
                    <li key={beneficio} className="flex items-start gap-100 text-body text-default">
                        <Check aria-hidden className="mt-025 size-icon-sm shrink-0 text-icon-brand" />
                        {beneficio}
                    </li>
                ))}
            </ul>
        </Card>
    )
}
