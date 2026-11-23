import type { PublicPlanDto } from "@/features/plans/types"
import { LandingSubscribeButton } from "@/features/billing/components/LandingSubscribeButton"
import type { PublicSubscribeStateDto } from "@/features/billing/types"
import { pricedCycles, subscribeFooterState } from "@/features/billing/utils/subscribe-footer"
import { subscribeHref } from "../utils/landing-cta"
import type { LandingContent } from "../schemas"
import { LandingPlanCard } from "./LandingPlanCard"
import { LandingSection } from "./LandingSection"
import { RevealItem, RevealList } from "./Reveal"

interface LandingPlansProps {
    plans: PublicPlanDto[]
    content: LandingContent["planos"]
    /** Pagamento disponível e texto do botão (integrações Pagamentos e Planos), lidos no servidor. */
    subscribe: PublicSubscribeStateDto
    signedIn: boolean
    signupOpen: boolean
}

/**
 * Planos ativos da integração "Planos", na ordem cadastrada (sobre o fundo de partículas da página). Sem plano ativo, não
 * aparece. Com o pagamento disponível, cada plano pago tem o botão de assinar (ZC-23); quem não entrou passa pela
 * entrada ou pelo cadastro e volta para `/assinar`.
 */
export function LandingPlans({ plans, content, subscribe, signedIn, signupOpen }: LandingPlansProps) {
    if (!plans.length) return null
    return (
        <LandingSection id="planos" eyebrow={content.chamada} title={content.titulo} description={content.descricao}>
            <RevealList className="grid gap-300 md:grid-cols-2 lg:grid-cols-3" label="Planos">
                {plans.map((plan) => (
                    <RevealItem key={plan.id} className="h-full">
                        <LandingPlanCard
                            plan={plan}
                            featuredLabel={content.rotuloDestaque}
                            footer={
                                subscribeFooterState({
                                    disponivel: subscribe.disponivel,
                                    ciclosComPreco: pricedCycles(plan),
                                    visitante: true,
                                    podeGerenciar: false,
                                    emVigor: false,
                                    vagasCompradas: false,
                                }) === "assinar" ? (
                                    <LandingSubscribeButton plan={plan} label={subscribe.textoBotao} hrefFor={(ciclo) => subscribeHref({ signedIn, signupOpen }, plan.id, ciclo)} />
                                ) : undefined
                            }
                        />
                    </RevealItem>
                ))}
            </RevealList>
        </LandingSection>
    )
}
