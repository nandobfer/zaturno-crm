import { HeroDashboard } from "./hero/HeroDashboard"
import { HeroFloatingCards } from "./hero/HeroFloatingCards"
import { HeroNetwork } from "./hero/HeroNetwork"

/**
 * Arte da direita da tela de entrada (ZC-3), reproduzida em SVG/CSS a partir da referência: rede de nós, globo
 * verde na base, painel/dashboard neon e os cartões flutuantes. Decorativa (oculta para leitores de tela); as
 * cores seguem o tema da plataforma.
 */
export function AuthHeroArt() {
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden" data-testid="auth-hero-art">
            <HeroNetwork />
            <HeroDashboard />
            <HeroFloatingCards />
        </div>
    )
}
