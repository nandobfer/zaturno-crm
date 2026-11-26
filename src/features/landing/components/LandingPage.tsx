"use client"

import { useEffect } from "react"
import { useReducedMotion } from "framer-motion"
import { HeroBackdrop } from "@/features/auth/components/hero/HeroBackdrop"
import type { PublicPlanDto } from "@/features/plans/types"
import type { PublicSubscribeStateDto } from "@/features/billing/types"
import type { LandingSectionId } from "../constants"
import type { LandingContent } from "../schemas"
import { landingCtas, type LandingCtas } from "../utils/landing-cta"
import { landingNavItems, visibleLandingSections } from "../utils/landing-sections"
import { LandingFeatures } from "./LandingFeatures"
import { LandingFinalCta } from "./LandingFinalCta"
import { LandingFooter } from "./LandingFooter"
import { LandingHeader } from "./LandingHeader"
import { LandingHero } from "./LandingHero"
import { LandingPlans } from "./LandingPlans"
import { LandingSteps } from "./LandingSteps"
import { LandingParticles } from "./particles/LandingParticles"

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
    const reduced = useReducedMotion()
    const ctas = landingCtas({ signedIn, signupOpen, labels: content.botoes })
    const hasPlans = plans.length > 0
    // Rolagem suave das âncoras só nesta página e sem movimento reduzido.
    useEffect(() => {
        if (reduced) return
        const root = document.documentElement
        const previous = root.style.scrollBehavior
        root.style.scrollBehavior = "smooth"
        return () => {
            root.style.scrollBehavior = previous
        }
    }, [reduced])

    return (
        <div data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className="relative min-h-screen w-full overflow-x-hidden bg-surface text-default safe-area" data-testid="landing-page">
            <HeroBackdrop />
            {/* Fundo único da página inteira (ZC-13): fixo na janela, atrás do topo, do conteúdo e do rodapé. */}
            <LandingParticles id="landing-background-particles" variant="dust" layer="page" />
            <LandingHeader ctas={ctas} nav={landingNavItems(content, { hasPlans })} />
            <main className="relative">
                <LandingHero ctas={ctas} content={content.inicio} network={content.particulas.redeNoInicio} />
                {visibleLandingSections(content.secoes, { hasPlans }).map((id) => (
                    <MiddleSection key={id} id={id} content={content} plans={plans} ctas={ctas} subscribe={subscribe} signedIn={signedIn} signupOpen={signupOpen} />
                ))}
            </main>
            <LandingFooter signedIn={signedIn} tagline={content.rodape.frase} signInLabel={content.botoes.entrar} />
        </div>
    )
}
