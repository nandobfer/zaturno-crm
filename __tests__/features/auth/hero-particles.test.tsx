// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"
import { particlesOptionsOf, stubCssToken, stubMatchMedia, tsParticlesReactMock } from "../../helpers/hero-particles"

const motionState = vi.hoisted(() => ({ reduced: false }))

vi.mock("framer-motion", () => ({ ...framerMotionMock(), useReducedMotion: () => motionState.reduced }))
vi.mock("@tsparticles/react", () => tsParticlesReactMock())
vi.mock("@tsparticles/slim", () => ({ loadSlim: vi.fn(async () => {}) }))
vi.mock("@tsparticles/plugin-manual-particles", () => ({ loadManualParticlesPlugin: vi.fn(async () => {}) }))

import { AuthHeroArt } from "@/features/auth/components/AuthHeroArt"
import { HeroParticles } from "@/features/auth/components/hero/HeroParticles"
import { buildHeroParticlesOptions, HERO_PARTICLES_COLOR_TOKEN, HERO_SEED_NODES } from "@/features/auth/components/hero/hero-particles-options"

const TOKEN_VALUE = "#29FA94"

beforeEach(() => {
    motionState.reduced = false
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe("opções da rede de partículas (ZC-8)", () => {
    it("partículas e linhas na cor do token, deriva lenta e ligação com o cursor só no canvas, sem clique", () => {
        const options = buildHeroParticlesOptions({ color: "rgb(1, 2, 3)", reducedMotion: false })
        expect(options.particles.paint.color.value).toBe("rgb(1, 2, 3)")
        expect(options.particles.links.color).toBe("rgb(1, 2, 3)")
        expect(options.particles.links.enable).toBe(true)
        expect(options.particles.move.enable).toBe(true)
        expect(options.particles.move.speed).toBeLessThan(1)
        expect(options.interactivity.detectsOn).toBe("canvas")
        expect(options.interactivity.events.onHover).toEqual({ enable: true, mode: "grab" })
        expect(options.interactivity.events.onClick.enable).toBe(false)
    })

    it("com movimento reduzido, a rede fica parada e o cursor não interage", () => {
        const options = buildHeroParticlesOptions({ color: TOKEN_VALUE, reducedMotion: true })
        expect(options.particles.move.enable).toBe(false)
        expect(options.interactivity.events.onHover.enable).toBe(false)
        expect(options.manualParticles).toHaveLength(13)
    })

    it("nasce nos 13 nós da arte original, em porcentagem da área, e com poucas partículas", () => {
        const options = buildHeroParticlesOptions({ color: TOKEN_VALUE, reducedMotion: false })
        expect(options.manualParticles).toHaveLength(13)
        expect(options.manualParticles[0]).toEqual({ position: { x: 43.5, y: 5, mode: "percent" }, options: { size: { value: 3 } } })
        for (const { x, y } of HERO_SEED_NODES) {
            expect(x).toBeGreaterThanOrEqual(0)
            expect(x).toBeLessThanOrEqual(100)
            expect(y).toBeGreaterThanOrEqual(0)
            expect(y).toBeLessThanOrEqual(100)
        }
        // `number.value` é o total (as sementes entram na conta): 13 sementes + 6 soltas.
        expect(options.particles.number.value).toBe(19)
        expect(options.particles.number.density.enable).toBe(false)
    })

    it("desempenho: limite de quadros, retina e pausa fora de foco ou fora da tela", () => {
        const options = buildHeroParticlesOptions({ color: TOKEN_VALUE, reducedMotion: false })
        expect(options.fpsLimit).toBeLessThanOrEqual(60)
        expect(options.detectRetina).toBe(true)
        expect(options.pauseOnBlur).toBe(true)
        expect(options.pauseOnOutsideViewport).toBe(true)
        expect(options.fullScreen.enable).toBe(false)
    })
})

describe("camada de partículas da arte (ZC-8)", () => {
    it("lê a cor do token do tema e é a única camada que recebe o ponteiro", () => {
        stubCssToken(HERO_PARTICLES_COLOR_TOKEN, ` ${TOKEN_VALUE}`)
        render(<HeroParticles />)
        const layer = screen.getByTestId("auth-hero-particles")
        expect(layer.getAttribute("aria-hidden")).toBe("true")
        // Classe = estrutura, não prova de hit-test: o happy-dom não herda `pointer-events` no estilo calculado. O
        // efeito real foi medido no navegador (aicontext, "Verificação da arte da entrada").
        expect(layer.classList.contains("pointer-events-auto")).toBe(true)
        const canvas = screen.getByTestId("tsparticles")
        expect(layer.contains(canvas)).toBe(true)
        expect(particlesOptionsOf(canvas)).toEqual(JSON.parse(JSON.stringify(buildHeroParticlesOptions({ color: TOKEN_VALUE, reducedMotion: false }))))
    })

    it("com movimento reduzido, entrega a configuração parada", () => {
        motionState.reduced = true
        stubCssToken(HERO_PARTICLES_COLOR_TOKEN, TOKEN_VALUE)
        render(<HeroParticles />)
        expect(particlesOptionsOf(screen.getByTestId("tsparticles"))).toEqual(JSON.parse(JSON.stringify(buildHeroParticlesOptions({ color: TOKEN_VALUE, reducedMotion: true }))))
    })

    it("sem o token do tema, não desenha (nada de cor fixa no lugar)", () => {
        stubCssToken(HERO_PARTICLES_COLOR_TOKEN, "")
        render(<HeroParticles />)
        expect(screen.getByTestId("auth-hero-particles")).toBeTruthy()
        expect(screen.queryByTestId("tsparticles")).toBeNull()
    })

    it("na arte a partir de xl, o canvas fica sob o globo e a raiz continua sem ponteiro", async () => {
        stubMatchMedia(true)
        stubCssToken(HERO_PARTICLES_COLOR_TOKEN, TOKEN_VALUE)
        render(<AuthHeroArt />)
        const art = screen.getByTestId("auth-hero-art")
        const layer = await screen.findByTestId("auth-hero-particles")
        expect(layer.parentElement).toBe(art)
        expect(art.firstElementChild).toBe(layer)
        expect(art.classList.contains("pointer-events-none")).toBe(true)
        expect(art.getAttribute("aria-hidden")).toBe("true")
        expect(screen.getByTestId("auth-hero-globe").parentElement).toBe(art)
    })

    it("abaixo de xl, o canvas nem monta", async () => {
        stubMatchMedia(false)
        stubCssToken(HERO_PARTICLES_COLOR_TOKEN, TOKEN_VALUE)
        render(<AuthHeroArt />)
        expect(screen.getByTestId("auth-hero-globe")).toBeTruthy()
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(screen.queryByTestId("auth-hero-particles")).toBeNull()
    })
})
