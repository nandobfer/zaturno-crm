// @vitest-environment happy-dom
import React from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"

const motionState = vi.hoisted(() => ({ reduced: false }))

vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "whileHover", "layout"])
    const motion = new Proxy(
        {},
        {
            get: (_target, tag: string) =>
                function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
                    const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
                    return React.createElement(tag, domProps, children)
                },
        },
    )
    return { motion, AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, useReducedMotion: () => motionState.reduced }
})

vi.mock("next-auth/react", () => ({ signIn: vi.fn() }))

import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignInForm } from "@/features/auth/components/SignInForm"
import { AUTH_SLIDE_INTERVAL_MS, AUTH_SLIDES } from "@/features/auth/constants"

/** A tela de entrada como a página monta (sem Google e sem cadastro aberto). */
function SignInPage() {
    return (
        <AuthLayout>
            <SignInForm googleEnabled={false} signupEnabled={false} callbackUrl={null} initialError={null} />
        </AuthLayout>
    )
}

function activeSlide(): number {
    return [...screen.getByTestId("login-carousel").children].findIndex((slide) => slide.getAttribute("data-active") === "true")
}

beforeEach(() => {
    motionState.reduced = false
})

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

describe("tela de login Zaturno", () => {
    it("mostra a marca Zaturno, a frase, a assinatura e o painel de entrada", () => {
        render(<SignInPage />)
        expect(screen.getAllByAltText("Zaturno CRM").length).toBeGreaterThan(0)
        expect(screen.getByText("Pessoas certas.")).toBeTruthy()
        expect(screen.getByText("Vendas reais.")).toBeTruthy()
        expect(screen.getByText("Dados em movimento")).toBeTruthy()
        expect(screen.getByText("para grandes conquistas.")).toBeTruthy()
        expect(screen.getByTestId("sign-in-form")).toBeTruthy()
    })

    it("não tem título próprio nem número de versão", () => {
        render(<SignInPage />)
        expect(screen.queryByRole("heading")).toBeNull()
        expect(screen.queryByText(/v\d+\.\d+/)).toBeNull()
    })

    it("sempre na marca da plataforma e no tema claro (nunca a de uma empresa)", () => {
        const { container } = render(
            <AuthLayout>
                <span />
            </AuthLayout>,
        )
        const main = container.querySelector("main")!
        expect(main.getAttribute("data-brand")).toBe("zaturno")
        expect(main.getAttribute("data-theme")).toBe("light")
        const classes = [...container.querySelectorAll("[class]")].map((el) => el.getAttribute("class") ?? "").join(" ")
        expect(classes).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    })

    it("o painel de entrada tem E-mail, Senha e Entrar (sem 'Em desenvolvimento')", () => {
        render(<SignInPage />)
        expect(screen.getByLabelText("E-mail")).toBeTruthy()
        expect(screen.getByLabelText("Senha").getAttribute("type")).toBe("password")
        expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy()
        expect(screen.queryByText("Em desenvolvimento")).toBeNull()
    })
})

describe("carrossel de fotos do login", () => {
    it("troca de foto a cada 6 segundos e volta à primeira no fim", () => {
        vi.useFakeTimers()
        render(<SignInPage />)
        expect(screen.getByTestId("login-carousel").children).toHaveLength(AUTH_SLIDES.length)
        expect(activeSlide()).toBe(0)
        act(() => vi.advanceTimersByTime(AUTH_SLIDE_INTERVAL_MS))
        expect(activeSlide()).toBe(1)
        act(() => vi.advanceTimersByTime(AUTH_SLIDE_INTERVAL_MS * (AUTH_SLIDES.length - 1)))
        expect(activeSlide()).toBe(0)
    })

    it("todas as fotos ficam montadas (a próxima já carregada) e são decorativas", () => {
        render(<SignInPage />)
        const carousel = screen.getByTestId("login-carousel")
        expect(carousel.getAttribute("aria-hidden")).toBe("true")
        expect(carousel.querySelectorAll("img")).toHaveLength(AUTH_SLIDES.length)
    })

    it("com movimento reduzido, fica parado na primeira foto", () => {
        motionState.reduced = true
        vi.useFakeTimers()
        render(<SignInPage />)
        act(() => vi.advanceTimersByTime(AUTH_SLIDE_INTERVAL_MS * 3))
        expect(activeSlide()).toBe(0)
    })
})
