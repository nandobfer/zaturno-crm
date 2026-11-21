import type { PublicPlanDto } from "@/features/plans/types"
import type { LandingContent } from "../schemas"
import { LandingPlanCard } from "./LandingPlanCard"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

/** Planos ativos da integração "Planos", na ordem cadastrada (sobre o fundo de partículas da página). Sem plano ativo, não aparece. */
export function LandingPlans({ plans, content }: { plans: PublicPlanDto[]; content: LandingContent["planos"] }) {
    if (!plans.length) return null
    return (
        <LandingSection id="planos" eyebrow={content.chamada} title={content.titulo} description={content.descricao}>
            <RevealList className="grid gap-300 md:grid-cols-2 lg:grid-cols-3" label="Planos">
                {plans.map((plan) => (
                    <RevealItem key={plan.id} className="h-full">
                        <LandingPlanCard plan={plan} featuredLabel={content.rotuloDestaque} />
                    </RevealItem>
                ))}
            </RevealList>
        </LandingSection>
    )
}
