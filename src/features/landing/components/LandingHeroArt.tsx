"use client"

import { HeroDashboard } from "@/features/auth/components/hero/HeroDashboard"
import { HeroFloatingCards } from "@/features/auth/components/hero/HeroFloatingCards"
import { HeroGlobe } from "@/features/auth/components/hero/HeroGlobe"

/**
 * Arte do início (a mesma da entrada: globo, painel neon e cartões flutuando), num quadro quadrado do tamanho da coluna.
 * Decorativa; a rede de partículas do início fica atrás de toda a seção.
 */
export function LandingHeroArt() {
    return (
        <div aria-hidden className="pointer-events-none relative aspect-square w-full select-none overflow-hidden rounded-400" data-testid="landing-hero-art">
            <HeroGlobe />
            <HeroDashboard />
            <HeroFloatingCards />
        </div>
    )
}
