"use client"

import dynamic from "next/dynamic"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { HeroDashboard } from "./hero/HeroDashboard"
import { HeroFloatingCards } from "./hero/HeroFloatingCards"
import { HeroGlobe } from "./hero/HeroGlobe"
import { HERO_PARTICLES_MEDIA_QUERY } from "./hero/hero-particles-options"

// Canvas só no cliente (lê o token do tema do DOM e desenha em canvas): sem divergência de hidratação.
const HeroParticles = dynamic(() => import("./hero/HeroParticles").then((mod) => mod.HeroParticles), { ssr: false })

/**
 * Arte da direita da tela de entrada (ZC-3/ZC-8): rede de partículas (tsParticles), globo verde na base, painel/dashboard
 * neon e os cartões flutuantes. Decorativa (oculta para leitores de tela); as cores seguem o tema da plataforma.
 * A raiz e as camadas por cima são `pointer-events-none`: só o canvas das partículas recebe o ponteiro. O canvas só
 * monta a partir de `xl` (`null` no servidor e na hidratação), quando a coluna da arte aparece.
 */
export function AuthHeroArt() {
    const wide = useMediaQuery(HERO_PARTICLES_MEDIA_QUERY)
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden" data-testid="auth-hero-art">
            {wide && <HeroParticles />}
            <HeroGlobe />
            <HeroDashboard />
            <HeroFloatingCards />
        </div>
    )
}
