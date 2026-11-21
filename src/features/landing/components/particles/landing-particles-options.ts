import type { ISourceOptions } from "@tsparticles/engine"

/**
 * Configurações do tsParticles da página de apresentação (ZC-9). Três climas, um canvas por bloco:
 * - `constellation` (início): rede de clientes que se liga ao cursor (`grab`) e ganha nós no clique (`push`);
 * - `dust` (planos): poeira neon subindo devagar, cintilando, que acompanha o cursor de leve (`parallax`);
 * - `network` (convite final): rede que abre espaço para o cursor (`repulse`).
 * A cor vem do token do tema da plataforma, lido do próprio elemento. Com movimento reduzido não há canvas (decisão
 * da página: nada se mexe), e no celular (`compact`) o número de partículas cai pela metade.
 */

export type LandingParticlesVariant = "constellation" | "dust" | "network"

/** Token do tema de onde sai a cor (o mesmo da arte da entrada). */
export { HERO_PARTICLES_COLOR_TOKEN as LANDING_PARTICLES_COLOR_TOKEN } from "@/features/auth/components/hero/hero-particles-options"

/** Decorativo: 30 quadros por segundo bastam, como na entrada. */
export const LANDING_FPS_LIMIT = 30

/** Partículas de cada clima (desktop; no celular, metade). */
export const LANDING_PARTICLE_COUNTS: Record<LandingParticlesVariant, number> = { constellation: 70, dust: 45, network: 50 }

/** Teto de partículas da constelação depois dos cliques (`push`). */
export const CONSTELLATION_LIMIT = 110

const base = {
    fullScreen: { enable: false },
    background: { color: { value: "transparent" } },
    detectRetina: true,
    fpsLimit: LANDING_FPS_LIMIT,
    pauseOnBlur: true,
    pauseOnOutsideViewport: true,
} as const

const count = (variant: LandingParticlesVariant, compact: boolean) => Math.round(LANDING_PARTICLE_COUNTS[variant] * (compact ? 0.5 : 1))

export function buildLandingParticlesOptions({ variant, color, compact }: { variant: LandingParticlesVariant; color: string; compact: boolean }): ISourceOptions {
    const paint = { color: { value: color }, fill: { enable: true } }
    if (variant === "constellation") {
        return {
            ...base,
            interactivity: {
                detectsOn: "window",
                events: { onHover: { enable: true, mode: "grab" }, onClick: { enable: true, mode: "push" } },
                modes: { grab: { distance: 190, links: { opacity: 0.55 } }, push: { quantity: 3 } },
            },
            particles: {
                number: { value: count(variant, compact), limit: { mode: "delete", value: CONSTELLATION_LIMIT }, density: { enable: false } },
                paint,
                shape: { type: "circle" },
                size: { value: { min: 1, max: 3 } },
                opacity: { value: { min: 0.35, max: 0.9 } },
                links: { enable: true, color, distance: 150, opacity: 0.22, width: 1 },
                move: { enable: true, speed: 0.5, direction: "none", random: true, straight: false, outModes: { default: "bounce" } },
            },
        }
    }
    if (variant === "dust") {
        return {
            ...base,
            interactivity: {
                detectsOn: "window",
                events: { onHover: { enable: true, mode: "parallax", parallax: { enable: true, force: 40, smooth: 12 } } },
            },
            particles: {
                number: { value: count(variant, compact), density: { enable: false } },
                paint,
                shape: { type: "circle" },
                size: { value: { min: 0.8, max: 2.6 } },
                opacity: { value: { min: 0.1, max: 0.7 }, animation: { enable: true, speed: 0.6, sync: false } },
                links: { enable: false },
                move: { enable: true, speed: { min: 0.15, max: 0.5 }, direction: "top", random: true, straight: false, outModes: { default: "out" } },
            },
        }
    }
    return {
        ...base,
        interactivity: {
            detectsOn: "window",
            events: { onHover: { enable: true, mode: "repulse" } },
            modes: { repulse: { distance: 110, duration: 0.4 } },
        },
        particles: {
            number: { value: count(variant, compact), density: { enable: false } },
            paint,
            shape: { type: "circle" },
            size: { value: { min: 1, max: 2.5 } },
            opacity: { value: { min: 0.3, max: 0.8 } },
            links: { enable: true, color, distance: 130, opacity: 0.2, width: 1 },
            move: { enable: true, speed: 0.4, direction: "none", random: true, straight: false, outModes: { default: "bounce" } },
        },
    }
}
