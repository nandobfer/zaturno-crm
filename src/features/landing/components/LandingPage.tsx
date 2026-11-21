"use client"

import { useEffect } from "react"
import { useReducedMotion } from "framer-motion"
import { HeroBackdrop } from "@/features/auth/components/hero/HeroBackdrop"
import type { PublicPlanDto } from "@/features/plans/types"
import { landingCtas } from "../utils/landing-cta"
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
}

/**
 * Página de apresentação pública (`/`, ZC-9): no clima da entrada (escura, com a marca da plataforma), com topo, início,
 * recursos, como funciona, planos, convite final e rodapé. Os botões dependem só da sessão, lida no servidor.
 */
export function LandingPage({ signedIn, signupOpen, plans }: LandingPageProps) {
    const reduced = useReducedMotion()
    const ctas = landingCtas({ signedIn, signupOpen })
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
        <div data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className="relative min-h-screen w-full overflow-x-hidden bg-surface text-default" data-testid="landing-page">
            <HeroBackdrop />
            {/* Fundo único da página inteira (ZC-13): fixo na janela, atrás do topo, do conteúdo e do rodapé. */}
            <LandingParticles id="landing-background-particles" variant="dust" layer="page" />
            <LandingHeader ctas={ctas} showPlans={plans.length > 0} />
            <main className="relative">
                <LandingHero ctas={ctas} />
                <LandingFeatures />
                <LandingSteps />
                <LandingPlans plans={plans} />
                <LandingFinalCta ctas={ctas} />
            </main>
            <LandingFooter signedIn={signedIn} />
        </div>
    )
}
