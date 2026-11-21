// @vitest-environment happy-dom
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"
import { particlesOptionsOf, stubCssToken, stubMatchMedia, tsParticlesReactMock } from "../../helpers/hero-particles"

const motionState = vi.hoisted(() => ({ reduced: false, near: true, visible: true }))
const fake = vi.hoisted(() => ({ container: { destroyed: false, play: vi.fn(), pause: vi.fn() } }))

// `once` é a montagem (perto da tela); sem `once`, se a camada está na tela agora (pausa e retomada).
vi.mock("framer-motion", () => ({ ...framerMotionMock(), useReducedMotion: () => motionState.reduced, useInView: (_ref: unknown, options?: { once?: boolean }) => (options?.once ? motionState.near : motionState.visible) }))
vi.mock("@tsparticles/react", () => tsParticlesReactMock(fake))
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
    detectRetina: boolean
    pauseOnBlur: boolean
    pauseOnOutsideViewport: boolean
    interactivity: { detectsOn: string; events: { onHover: { mode: string }; onClick?: { enable: boolean; mode: string } } }
    particles: { number: { value: number; limit?: { value: number } }; paint: { color: { value: string } }; links: { enable: boolean }; move: { direction: string } }
}

beforeEach(() => {
    motionState.reduced = false
    motionState.near = true
    motionState.visible = true
    fake.container.play.mockClear()
    fake.container.pause.mockClear()
    stubMatchMedia(false)
})
afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe("opções das partículas da página de apresentação (ZC-9, ZC-13)", () => {
    it("dois climas, sem tela cheia, com teto de quadros acima da taxa da tela e pausa fora da tela e sem foco", () => {
        // Teto acima de 60: com 30 (ou exatamente 60) o limitador do pacote pula quadros pela variação do rAF.
        expect(LANDING_FPS_LIMIT).toBeGreaterThan(60)
        expect(Object.keys(LANDING_PARTICLE_COUNTS).sort()).toEqual(["constellation", "dust"])
        for (const variant of ["constellation", "dust"] as const) {
            const options = buildLandingParticlesOptions({ variant, color: "#29FA94", compact: false }) as unknown as Options
            expect(options.fullScreen.enable).toBe(false)
            expect(options.fpsLimit).toBe(LANDING_FPS_LIMIT)
            expect(options.detectRetina).toBe(false)
            expect(options.pauseOnBlur).toBe(true)
            expect(options.pauseOnOutsideViewport).toBe(true)
            expect(options.particles.paint.color.value).toBe("#29FA94")
            expect(options.interactivity.detectsOn).toBe("window")
            expect(options.particles.number.value).toBe(LANDING_PARTICLE_COUNTS[variant])
        }
    })

    it("constelação liga ao cursor e ganha nós no clique (com teto); poeira sobe sem linhas e segue o cursor de leve", () => {
        const constellation = buildLandingParticlesOptions({ variant: "constellation", color: "#fff", compact: false }) as unknown as Options
        expect(constellation.interactivity.events.onHover.mode).toBe("grab")
        expect(constellation.interactivity.events.onClick).toEqual({ enable: true, mode: "push" })
        expect(constellation.particles.number.limit?.value).toBe(CONSTELLATION_LIMIT)
        const dust = buildLandingParticlesOptions({ variant: "dust", color: "#fff", compact: false }) as unknown as Options
        expect(dust.particles.links.enable).toBe(false)
        expect(dust.particles.move.direction).toBe("top")
        expect(dust.interactivity.events.onHover.mode).toBe("parallax")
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
        expect(layer.classList.contains("absolute")).toBe(true)
    })

    it("fundo da página: camada fixa na janela (não acompanha a rolagem)", async () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        render(<LandingParticles id="landing-background-particles" variant="dust" layer="page" />)
        await screen.findByTestId("tsparticles")
        const layer = screen.getByTestId("landing-particles-dust")
        expect(layer.classList.contains("fixed")).toBe(true)
        expect(layer.classList.contains("absolute")).toBe(false)
        expect(layer.classList.contains("pointer-events-none")).toBe(true)
    })

    it("fora da tela pausa e, de volta, retoma (o pacote não pausa sozinho com o cursor lido na janela)", async () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        const view = render(<LandingParticles id="landing-cta-particles" variant="constellation" />)
        await screen.findByTestId("tsparticles")
        expect(fake.container.pause).not.toHaveBeenCalled()
        motionState.visible = false
        view.rerender(<LandingParticles id="landing-cta-particles" variant="constellation" />)
        expect(fake.container.pause).toHaveBeenCalledTimes(1)
        motionState.visible = true
        view.rerender(<LandingParticles id="landing-cta-particles" variant="constellation" />)
        expect(fake.container.play).toHaveBeenCalledTimes(1)
    })

    it("carregado já fora da tela: nasce pausado", async () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        motionState.visible = false
        render(<LandingParticles id="landing-hero-particles" variant="constellation" />)
        await screen.findByTestId("tsparticles")
        expect(fake.container.pause).toHaveBeenCalled()
        expect(fake.container.play).not.toHaveBeenCalled()
    })

    it("com movimento reduzido ou longe da tela, nenhum canvas", () => {
        stubCssToken(LANDING_PARTICLES_COLOR_TOKEN, "#29FA94")
        motionState.reduced = true
        render(<LandingParticles id="a" variant="dust" />)
        expect(screen.queryByTestId("tsparticles")).toBeNull()
        cleanup()
        motionState.reduced = false
        motionState.near = false
        render(<LandingParticles id="b" variant="dust" />)
        expect(screen.queryByTestId("tsparticles")).toBeNull()
    })

    it("sem o token de cor, não desenha", () => {
        render(<LandingParticles id="c" variant="constellation" />)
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
