/** @vitest-environment happy-dom */

import React from "react"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

// O FAB do Agente Assistente (ZC-20) tem testes próprios; aqui a casca é testada sem ele.
vi.mock("@/features/assistant/components/AssistantFab", () => ({ AssistantFab: () => null }))
// Guias de primeiros passos e realce do agente (ZC-24): fora do escopo da moldura.
vi.mock("@/features/guides/components/host/GuideHost", () => ({ GuideHost: () => null }))
vi.mock("@/features/guides/components/host/AgentHighlight", () => ({ AgentHighlight: () => null }))
vi.mock("@/features/guides/components/selection/GuideSelectionMode", () => ({ GuideSelectionMode: () => null }))
vi.mock("framer-motion", () => framerMotionMock())
const nav = vi.hoisted(() => ({ pathname: "/acme/dashboard" }))
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn() }) }))
vi.mock("next/link", () => ({
    default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))
vi.mock("@/features/auth/session-client", () => ({ signOut: vi.fn(), useSessionStatus: () => "authenticated" }))
vi.mock("@/features/users/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ data: { nome: "Ana", cargos: [] } }) }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ isLoading: false, canAny: () => true }) }))
vi.mock("@/features/layout/components/CompanySwitcher", () => ({ CompanySwitcher: () => null }))
vi.mock("@/features/layout/components/RouteGuard", () => ({ RouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock("@/lib/pusher/RealtimeStatusBanner", () => ({ RealtimeStatusBanner: () => null }))
vi.mock("@/features/view-as/hooks/useViewAsShell", () => ({
    useViewAsShell: () => ({ canSimulate: false, menu: {}, currentSlug: "acme", needsBranch: false, chooseBranch: vi.fn() }),
}))

import { AppShell } from "@/features/layout/components/AppShell"
import { COMPANY_AREAS, COMPANY_NAV } from "@/features/layout/navigation"

function renderShell() {
    return render(
        <AppShell
            area="company"
            sections={COMPANY_NAV}
            areas={COMPANY_AREAS}
            basePath="/acme"
            navLabel="Menu principal"
            company={{ slug: "acme", name: "Acme", logoUrl: null }}
            homeHref="/acme/dashboard"
        >
            <p>conteúdo</p>
        </AppShell>,
    )
}

const flushFrames = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))

beforeEach(() => {
    window.innerWidth = 500
    nav.pathname = "/acme/dashboard"
})
afterEach(cleanup)

describe("AppShell — gaveta do menu e atalho (padrão Shell do DS Zaturno)", () => {
    it("o primeiro link da página pula para o conteúdo", () => {
        renderShell()
        const skip = screen.getByRole("link", { name: "Pular para o conteúdo" })
        expect(skip.getAttribute("href")).toBe("#main-content")
        expect(document.getElementById("main-content")?.tagName).toBe("MAIN")
    })

    it("abre com aria-expanded, foca o primeiro link, deixa o resto inerte e fecha com Esc devolvendo o foco", async () => {
        renderShell()
        const menuButton = screen.getByRole("button", { name: "Abrir menu" })
        expect(menuButton.getAttribute("aria-expanded")).toBe("false")

        fireEvent.click(menuButton)
        expect(menuButton.getAttribute("aria-expanded")).toBe("true")
        expect(screen.getByRole("dialog", { name: "Menu principal" })).toBeTruthy()
        expect(menuButton.closest("[inert]")).not.toBeNull()
        await flushFrames()
        expect(document.activeElement?.textContent).toContain("Meu dia")

        fireEvent.keyDown(document, { key: "Escape" })
        expect(screen.queryByRole("dialog")).toBeNull()
        await flushFrames()
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Abrir menu" }))
    })

    it("ZC-49: no app instalado, a moldura e a gaveta do menu ficam fora do notch e da barra de gestos", () => {
        renderShell()
        const frame = document.getElementById("main-content")!.closest(".h-dvh")!
        expect(frame.classList.contains("safe-area")).toBe(true)
        fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }))
        const drawer = within(screen.getByRole("dialog", { name: "Menu principal" })).getByTestId("app-sidebar")
        for (const name of ["safe-area-y", "safe-area-l"]) expect(drawer.classList.contains(name)).toBe(true)
    })

    it("fecha pelo botão \"Fechar menu\" e pelo fundo escurecido", () => {
        renderShell()
        fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }))
        fireEvent.click(screen.getByRole("button", { name: "Fechar menu" }))
        expect(screen.queryByRole("dialog")).toBeNull()

        fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }))
        fireEvent.click(screen.getByTestId("sidebar-drawer-backdrop"))
        expect(screen.queryByRole("dialog")).toBeNull()
    })

    it("ZC-59: fecha a cada troca de rota (voltar do aparelho com a gaveta aberta), como no Opex", () => {
        const view = renderShell()
        fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }))
        expect(screen.getByRole("dialog", { name: "Menu principal" })).toBeTruthy()
        nav.pathname = "/acme/funil"
        view.rerender(
            <AppShell area="company" sections={COMPANY_NAV} areas={COMPANY_AREAS} basePath="/acme" navLabel="Menu principal" company={{ slug: "acme", name: "Acme", logoUrl: null }} homeHref="/acme/dashboard">
                <p>conteúdo</p>
            </AppShell>,
        )
        expect(screen.queryByRole("dialog")).toBeNull()
    })
})
