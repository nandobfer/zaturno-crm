import type { PublicPlanDto } from "@/features/plans/types"
import { LANDING_PLANS } from "../content"
import { LandingPlanCard } from "./LandingPlanCard"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"
import { LandingParticles } from "./particles/LandingParticles"

/** Planos ativos da integração "Planos", na ordem cadastrada, sobre a poeira neon. Sem plano ativo, não aparece. */
export function LandingPlans({ plans }: { plans: PublicPlanDto[] }) {
    if (!plans.length) return null
    return (
        <div className="relative">
            <LandingParticles id="landing-plans-particles" variant="dust" />
            <LandingSection id="planos" eyebrow={LANDING_PLANS.eyebrow} title={LANDING_PLANS.title} description={LANDING_PLANS.description}>
                <RevealList className="grid gap-300 md:grid-cols-2 lg:grid-cols-3" label="Planos">
                    {plans.map((plan) => (
                        <RevealItem key={plan.id} className="h-full">
                            <LandingPlanCard plan={plan} />
                        </RevealItem>
                    ))}
                </RevealList>
            </LandingSection>
        </div>
    )
}
