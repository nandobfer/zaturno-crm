// @vitest-environment happy-dom
import React from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { stubCssToken, stubMatchMedia, tsParticlesReactMock } from "../../helpers/hero-particles"

const motionState = vi.hoisted(() => ({ reduced: false, animated: [] as unknown[] }))

vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "whileHover", "layout"])
    const motion = new Proxy(
        {},
        {
            get: (_target, tag: string) =>
                function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
                    if (props["data-testid"]) motionState.animated.push(props.animate)
                    const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
                    return React.createElement(tag, domProps, children)
                },
        },
    )
    return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, useReducedMotion: () => motionState.reduced }
})

vi.mock("next-auth/react", () => ({ signIn: vi.fn() }))
vi.mock("@tsparticles/react", () => tsParticlesReactMock())
vi.mock("@tsparticles/slim", () => ({ loadSlim: vi.fn(async () => {}) }))
vi.mock("@tsparticles/plugin-manual-particles", () => ({ loadManualParticlesPlugin: vi.fn(async () => {}) }))

import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"
import { SignInForm } from "@/features/auth/components/SignInForm"
import { PasswordResetUnavailable } from "@/features/auth/components/PasswordResetScreens"

function SignInPage() {
    return (
        <AuthLayout>
            <SignInForm googleEnabled={false} signupEnabled={false} callbackUrl={null} initialError={null} />
        </AuthLayout>
    )
}

beforeEach(() => {
    motionState.reduced = false
    motionState.animated = []
    // Tela larga (a arte aparece a partir de xl) e o token do tema, que o happy-dom não carrega do CSS.
    stubMatchMedia(true)
    stubCssToken("--zaturno-destaque", "#29FA94")
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe("moldura de entrada (ZC-3)", () => {
    it("sempre escura e sempre na marca da plataforma (nunca a de uma empresa), sem cor fixa nas classes", () => {
        const { container } = render(
            <AuthLayout>
                <span />
            </AuthLayout>,
        )
        const main = container.querySelector("main")!
        expect(main.getAttribute("data-brand")).toBe("zaturno")
        expect(main.getAttribute("data-theme")).toBe("dark")
        expect(main.style.colorScheme).toBe("dark")
        // App instalado (ZC-49): a moldura de entrada fica fora do notch e da barra de gestos.
        expect(main.classList.contains("safe-area")).toBe(true)
        const classes = [...container.querySelectorAll("[class]")].map((el) => el.getAttribute("class") ?? "").join(" ")
        expect(classes).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    })

    it("coluna da esquerda com o logo com nome e o conteúdo; arte decorativa na coluna da direita", async () => {
        render(<SignInPage />)
        const content = screen.getByTestId("auth-content-column")
        const logo = screen.getByAltText("Zaturno CRM")
        expect(content.contains(logo)).toBe(true)
        expect(logo.getAttribute("src")).toContain("zaturno-logo-nome.webp")
        expect(content.contains(screen.getByTestId("sign-in-form"))).toBe(true)
        const art = screen.getByTestId("auth-hero-art")
        expect(screen.getByTestId("auth-art-column").contains(art)).toBe(true)
        expect(art.getAttribute("aria-hidden")).toBe("true")
        for (const id of ["auth-hero-dashboard", "auth-hero-globe", "auth-hero-user", "auth-hero-goal", "auth-hero-handshake", "auth-hero-dollar", "auth-hero-chart"]) {
            expect(art.contains(screen.getByTestId(id)), id).toBe(true)
        }
        // A rede de nós agora é o canvas do tsParticles (carregado só no cliente).
        const particles = await screen.findByTestId("tsparticles")
        expect(art.contains(particles)).toBe(true)
    })

    it("respiro lateral padrão do sistema (sem recuo de 10% da tela) e o logo leva à página de apresentação", () => {
        render(<SignInPage />)
        const content = screen.getByTestId("auth-content-column")
        for (const cls of PAGE_GUTTER_X.split(" ")) expect(content.classList.contains(cls)).toBe(true)
        expect(content.getAttribute("class")).not.toMatch(/pl-\[10vw\]|sm:px-12/)
        const link = screen.getByRole("link", { name: "Zaturno CRM: página inicial" })
        expect(link.getAttribute("href")).toBe("/")
        expect(link.contains(screen.getByAltText("Zaturno CRM"))).toBe(true)
    })

    it("a arte some antes do formulário apertar (só aparece a partir de xl)", () => {
        render(<SignInPage />)
        const column = screen.getByTestId("auth-art-column")
        expect(column.classList.contains("hidden")).toBe(true)
        expect(column.classList.contains("xl:block")).toBe(true)
    })

    it("os cartões flutuam; com movimento reduzido, ficam parados", () => {
        render(<SignInPage />)
        expect(motionState.animated.some((value) => value !== undefined)).toBe(true)
        cleanup()
        motionState.reduced = true
        motionState.animated = []
        render(<SignInPage />)
        expect(motionState.animated.length).toBeGreaterThan(0)
        expect(motionState.animated.every((value) => value === undefined)).toBe(true)
    })

    it("Esqueci minha senha indisponível (ZC-78): na mesma moldura, sem formulário, com volta para a entrada", () => {
        const { container } = render(
            <AuthLayout>
                <PasswordResetUnavailable title="Esqueci minha senha" />
            </AuthLayout>,
        )
        expect(screen.getByTestId("auth-content-column").contains(screen.getByTestId("password-reset-unavailable"))).toBe(true)
        expect(screen.queryByText("Em desenvolvimento")).toBeNull()
        expect(container.querySelector("form, input")).toBeNull()
        expect(screen.getByRole("link", { name: "Voltar para a entrada" }).getAttribute("href")).toBe("/sign-in")
    })
})
