"use client"

import { useEffect, type ReactNode } from "react"
import { useReducedMotion } from "framer-motion"
import { HeroBackdrop } from "@/features/auth/components/hero/HeroBackdrop"
import type { LandingContent } from "../schemas"
import type { LandingCtas } from "../utils/landing-cta"
import type { LandingAgentsNav } from "../utils/agent-nav"
import type { LandingNavItem } from "../utils/landing-sections"
import { LandingFooter } from "./LandingFooter"
import { LandingHeader } from "./LandingHeader"
import { LandingParticles } from "./particles/LandingParticles"

export interface LandingShellProps {
    signedIn: boolean
    ctas: LandingCtas
    nav: LandingNavItem[]
    agents: LandingAgentsNav
    content: LandingContent
    testId?: string
    children: ReactNode
}

/**
 * Casca das páginas públicas de marketing (`/` e as páginas dos agentes, ZC-58): clima escuro com a marca da
 * plataforma, brilhos, o fundo único de partículas fixo na janela (ZC-13), topo, `main` e rodapé. Rolagem suave das
 * âncoras só aqui e sem movimento reduzido.
 */
export function LandingShell({ signedIn, ctas, nav, agents, content, testId = "landing-page", children }: LandingShellProps) {
    const reduced = useReducedMotion()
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
        <div data-theme="dark" data-brand="zaturno" style={{ colorScheme: "dark" }} className="relative min-h-screen w-full overflow-x-hidden bg-surface text-default safe-area" data-testid={testId}>
            <HeroBackdrop />
            {/* Fundo único da página inteira (ZC-13): fixo na janela, atrás do topo, do conteúdo e do rodapé. */}
            <LandingParticles id="landing-background-particles" variant="dust" layer="page" />
            <LandingHeader ctas={ctas} nav={nav} agents={agents} highlight={content.destaqueAgentes} />
            <main className="relative">{children}</main>
            <LandingFooter signedIn={signedIn} tagline={content.rodape.frase} signInLabel={content.botoes.entrar} agents={agents} />
        </div>
    )
}
