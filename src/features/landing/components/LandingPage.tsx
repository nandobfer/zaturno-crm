"use client"

import type { PublicPlanDto } from "@/features/plans/types"
import type { PublicSubscribeStateDto } from "@/features/billing/types"
import type { LandingSectionId } from "../constants"
import type { LandingContent } from "../schemas"
import { landingCtas, type LandingCtas } from "../utils/landing-cta"
import { landingAgentsNav } from "../utils/agent-nav"
import { landingNavItems, visibleLandingSections } from "../utils/landing-sections"
import { LandingFeatures } from "./LandingFeatures"
import { LandingFinalCta } from "./LandingFinalCta"
import { LandingHero } from "./LandingHero"
import { LandingPlans } from "./LandingPlans"
import { LandingShell } from "./LandingShell"
import { LandingSteps } from "./LandingSteps"

export interface LandingPageProps {
    /** Há sessão (com ou sem perfil ativo): mostra "Acessar meus CRMs". Decidido no servidor. */
    signedIn: boolean
    /** Cadastro aberto (perfil padrão e termos publicados): "Testar agora" vai ao cadastro; senão, à entrada. */
    signupOpen: boolean
    plans: PublicPlanDto[]
    /** Botão de assinar dos planos (ZC-23): pagamento disponível e texto, lidos no servidor. */
    subscribe: PublicSubscribeStateDto
    /** Conteúdo vigente da integração "Landing Page" (ou o de fábrica), lido no servidor. */
    content: LandingContent
}

interface MiddleSectionProps {
    id: LandingSectionId
    content: LandingContent
    plans: PublicPlanDto[]
    ctas: LandingCtas
    subscribe: PublicSubscribeStateDto
    signedIn: boolean
    signupOpen: boolean
}

function MiddleSection({ id, content, plans, ctas, subscribe, signedIn, signupOpen }: MiddleSectionProps) {
    if (id === "recursos") return <LandingFeatures content={content.recursos} />
    if (id === "como-funciona") return <LandingSteps content={content.passos} />
    if (id === "planos") return <LandingPlans plans={plans} content={content.planos} subscribe={subscribe} signedIn={signedIn} signupOpen={signupOpen} />
    return <LandingFinalCta ctas={ctas} content={content.convite} />
}

/**
 * Página de apresentação pública (`/`, ZC-9): no clima da entrada (escura, com a marca da plataforma), com topo, início,
 * as seções do meio na ordem publicada na integração "Landing Page" (ZC-14; recursos, como funciona, planos e convite
 * final, cada uma podendo ser escondida) e rodapé. Os botões dependem só da sessão, lida no servidor.
 */
export function LandingPage({ signedIn, signupOpen, plans, subscribe, content }: LandingPageProps) {
    const ctas = landingCtas({ signedIn, signupOpen, labels: content.botoes })
    const hasPlans = plans.length > 0
    return (
        <LandingShell signedIn={signedIn} ctas={ctas} nav={landingNavItems(content, { hasPlans })} agents={landingAgentsNav(content.agentes)} content={content}>
            <LandingHero ctas={ctas} content={content.inicio} network={content.particulas.redeNoInicio} />
            {visibleLandingSections(content.secoes, { hasPlans }).map((id) => (
                <MiddleSection key={id} id={id} content={content} plans={plans} ctas={ctas} subscribe={subscribe} signedIn={signedIn} signupOpen={signupOpen} />
            ))}
        </LandingShell>
    )
}
