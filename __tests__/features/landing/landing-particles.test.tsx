// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"
import { particlesOptionsOf, stubCssToken, stubMatchMedia, tsParticlesReactMock } from "../../helpers/hero-particles"

const motionState = vi.hoisted(() => ({ reduced: false, inView: true }))

vi.mock("framer-motion", () => ({ ...framerMotionMock(), useReducedMotion: () => motionState.reduced, useInView: () => motionState.inView }))
vi.mock("@tsparticles/react", () => tsParticlesReactMock())
vi.mock("@tsparticles/slim", () => ({ loadSlim: vi.fn(async () => {}) }))
vi.mock("@tsparticles/plugin-manual-particles", () => ({ loadManualParticlesPlugin: vi.fn(async () => {}) }))
// `next/dynamic` sem o bundler: carrega o canvas de forma síncrona.
vi.mock("next/dynamic", async () => {
    const mod = await import("@/features/landing/components/particles/LandingParticlesCanvas")
    return { default: () => mod.LandingParticlesCanvas }
})

import { LandingParticles } from "@/features/landing/components/particles/LandingParticles"
import { buildLandingParticlesOptions, CONSTELLATION_LIMIT, LANDING_FPS_LIMIT, LANDING_PARTICLE_COUNTS, LANDING_PARTICLES_COLOR_TOKEN } from "@/features/landing/components/particles/landing-particles-options"
import { registerParticlesPlugins } from "@/components/particles/register-particles"

type Options = {
    fullScreen: { enable: boolean }
    fpsLimit: number
    pauseOnBlur: boolean
    pauseOnOutsideViewport: boolean
    interactivity: { detectsOn: string; events: { onHover: { mode: string }; onClick?: { enable: boolean; mode: string } } }
    particles: { number: { value: number; limit?: { value: number } }; paint: { color: { value: string } }; links: { enable: boolean }; move: { direction: string } }
}

beforeEach(() => {
    motionState.reduced = false
    motionState.inView = true
    stubMatchMedia(false)
})
afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe("opções das partículas da página de apresentação (ZC-9)", () => {
    it("três climas, todos sem tela cheia, com 30 fps e pausa fora da tela e sem foco", () => {
        for (const variant of ["constellation", "dust", "network"] as const) {
            const options = buildLandingParticlesOptions({ variant, color: "#29FA94", compact: false }) as unknown as Options
            expect(options.fullScreen.enable).toBe(false)
            expect(options.fpsLimit).toBe(LANDING_FPS_LIMIT)
            expect(options.pauseOnBlur).toBe(true)
            expect(options.pauseOnOutsideViewport).toBe(true)
            expect(options.particles.paint.color.value).toBe("#29FA94")
            expect(options.interactivity.detectsOn).toBe("window")
            expect(options.particles.number.value).toBe(LANDING_PARTICLE_COUNTS[variant])
        }
    })

    it("constelação liga ao cursor e ganha nós no clique (com teto); poeira sobe sem linhas; rede final se afasta do cursor", () => {
        const constellation = buildLandingParticlesOptions({ variant: "constellation", color: "#fff", compact: false }) as unknown as Options
        expect(constellation.interactivity.events.onHover.mode).toBe("grab")
        expect(constellation.interactivity.events.onClick).toEqual({ enable: true, mode: "push" })
        expect(constellation.particles.number.limit?.value).toBe(CONSTELLATION_LIMIT)
        const dust = buildLandingParticlesOptions({ variant: "dust", color: "#fff", compact: false }) as unknown as Options
        expect(dust.particles.links.enable).toBe(false)
        expect(dust.particles.move.direction).toBe("top")
        expect((buildLandingParticlesOptions({ variant: "network", color: "#fff", compact: false }) as unknown as Options).interactivity.events.onHover.mode).toBe("repulse")
    })

    it("no celular, metade das partículas", () => {
        const options = buildLandingParticlesOptions({ variant: "constellation", color: "#fff", compact: true }) as unknown as Options
        expect(options.particles.number.value).toBe(LANDING_PARTICLE_COUNTS.constellation / 2)
    })
})

describe("camada de partículas", () => {
    it("perto da tela: monta o canvas com id próprio e a cor do token, sem capturar o ponteiro", async () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        render(<LandingParticles id="landing-hero-particles" variant="constellation" />)
        const canvas = await screen.findByTestId("tsparticles")
        expect(canvas.getAttribute("data-id")).toBe("landing-hero-particles")
        expect((particlesOptionsOf(canvas) as Options).particles.paint.color.value).toBe("#29FA94")
        const layer = screen.getByTestId("landing-particles-constellation")
        expect(layer.classList.contains("pointer-events-none")).toBe(true)
        expect(layer.getAttribute("aria-hidden")).toBe("true")
    })

    it("com movimento reduzido ou longe da tela, nenhum canvas", () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        motionState.reduced = true
        render(<LandingParticles id="a" variant="dust" />)
        expect(screen.queryByTestId("tsparticles")).toBeNull()
        cleanup()
        motionState.reduced = false
        motionState.inView = false
        render(<LandingParticles id="b" variant="dust" />)
        expect(screen.queryByTestId("tsparticles")).toBeNull()
    })

    it("sem o token de cor, não desenha", () => {
        render(<LandingParticles id="c" variant="network" />)
        expect(screen.queryByTestId("tsparticles")).toBeNull()
    })

    it("a entrada e a página de apresentação registram os plugins pela MESMA função (o provedor exige init estável)", () => {
        expect(typeof registerParticlesPlugins).toBe("function")
        for (const file of ["src/features/auth/components/hero/HeroParticles.tsx", "src/features/landing/components/particles/LandingParticlesCanvas.tsx"]) {
            const source = readFileSync(join(process.cwd(), file), "utf8")
            expect(source, file).toContain('import { registerParticlesPlugins } from "@/components/particles/register-particles"')
            expect(source, file).toContain("<ParticlesProvider init={registerParticlesPlugins}>")
        }
    })
})
