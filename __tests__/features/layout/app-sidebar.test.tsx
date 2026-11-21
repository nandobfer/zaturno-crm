/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({
    keys: new Set<string>(),
    isLoading: false,
    pathname: "/acme/funil",
}))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }))
vi.mock("next/link", () => ({
    default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))
vi.mock("@/features/users/hooks/usePermissions", () => ({
    usePermissions: () => ({
        isLoading: mocks.isLoading,
        canAny: (keys: readonly string[]) => !mocks.isLoading && keys.some((key) => mocks.keys.has(key)),
    }),
}))

import { AppSidebar } from "@/features/layout/components/AppSidebar"
import { COMPANY_AREAS, COMPANY_NAV } from "@/features/layout/navigation"
import type { NavBadges } from "@/features/layout/types"

function renderSidebar(options: { collapsed?: boolean; badges?: NavBadges; onToggle?: () => void } = {}) {
    return render(
        <AppSidebar
            scope="company"
            sections={COMPANY_NAV}
            areas={COMPANY_AREAS}
            basePath="/acme"
            navLabel="Menu principal"
            collapsed={options.collapsed ?? false}
            canCollapse
            onToggleCollapsed={options.onToggle ?? (() => {})}
            badges={options.badges}
        />,
    )
}

const area = (name: string) => within(screen.getByRole("toolbar", { name: "Áreas do menu" })).getByRole("button", { name })

beforeEach(() => {
    mocks.keys = new Set(["dashboard.view", "funnel.view", "conversations.view", "clients.view", "products.view"])
    mocks.isLoading = false
    mocks.pathname = "/acme/funil"
    window.localStorage.clear()
    document.documentElement.dataset.themeMode = "default"
})
afterEach(cleanup)

describe("menu lateral por áreas (#188)", () => {
    it("só as áreas com itens liberados; a da página aberta fica selecionada e o menu mostra só ela", () => {
        renderSidebar()
        expect(within(screen.getByRole("toolbar", { name: "Áreas do menu" })).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Vendas", "Cadastros"])
        expect(area("Vendas").getAttribute("aria-pressed")).toBe("true")
        expect(screen.getByRole("link", { name: /Funil/ }).getAttribute("aria-current")).toBe("page")
        expect(screen.queryByRole("link", { name: /Clientes/ })).toBeNull()
    })

    it("escolher outra área troca os itens sem navegar; as setas passam de área", () => {
        renderSidebar()
        fireEvent.click(area("Cadastros"))
        expect(screen.getByRole("link", { name: /Clientes/ })).toBeTruthy()
        expect(screen.queryByRole("link", { name: /Funil/ })).toBeNull()
        expect(window.localStorage.getItem("crm-sidebar-area-company")).toBe("cadastros")
        fireEvent.keyDown(area("Cadastros"), { key: "ArrowRight" })
        expect(area("Vendas").getAttribute("aria-pressed")).toBe("true")
    })

    it("com menos de duas áreas visíveis, o seletor não aparece", () => {
        mocks.keys = new Set(["funnel.view"])
        renderSidebar()
        expect(screen.queryByRole("toolbar")).toBeNull()
        expect(screen.getByRole("link", { name: /Funil/ })).toBeTruthy()
    })

    it("contador em pílula com 99+ e texto para leitor de tela", () => {
        renderSidebar({ badges: { unread: 150, leads: 3 } })
        const atendimento = screen.getByRole("link", { name: /Atendimento/ })
        expect(atendimento.textContent).toContain("99+")
        expect(atendimento.textContent).toContain("150 conversas não lidas")
    })

    it("seção recolhida mostra a soma dos contadores e é lembrada por parte do sistema", () => {
        renderSidebar({ badges: { unread: 2, leads: 3 } })
        fireEvent.click(within(screen.getByRole("navigation", { name: "Menu principal" })).getByRole("button", { name: "Vendas" }))
        expect(screen.getByTestId("section-badge-total").textContent).toBe("5")
        expect(JSON.parse(window.localStorage.getItem("crm-sidebar-closed-sections-company") ?? "[]")).toEqual(["vendas"])
    })

    it("trilho: nome na dica, contador vira ponto, seções viram divisores e o tema é um botão só", () => {
        renderSidebar({ collapsed: true, badges: { unread: 2 } })
        const atendimento = screen.getByRole("link", { name: "Atendimento" })
        expect(atendimento.querySelector("[data-testid='sidebar-badge-dot']")?.textContent).toBe("2 conversas não lidas")
        expect(within(screen.getByRole("navigation", { name: "Menu principal" })).queryByRole("button", { name: "Vendas" })).toBeNull()
        expect(screen.getByRole("group", { name: "Vendas" })).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: "Tema: Padrão. Trocar para Claro" }))
        expect(document.documentElement.dataset.themeMode).toBe("light")
        expect(screen.getByRole("button", { name: "Expandir menu" })).toBeTruthy()
    })

    it("rodapé: \"TEMA\" com Padrão/Claro/Escuro e \"Recolher menu\"", () => {
        const onToggle = vi.fn()
        renderSidebar({ onToggle })
        const themes = screen.getByRole("radiogroup", { name: "Tema" })
        expect(Array.from(themes.querySelectorAll("[role=radio]")).map((radio) => radio.textContent)).toEqual(["Padrão", "Claro", "Escuro"])
        fireEvent.click(screen.getByRole("radio", { name: "Claro" }))
        expect(document.documentElement.dataset.themeMode).toBe("light")
        expect(document.cookie).toContain("sp-theme-mode=light")
        fireEvent.click(screen.getByRole("button", { name: "Recolher menu" }))
        expect(onToggle).toHaveBeenCalled()
    })

    it("carregando permissões: 6 linhas de esqueleto anunciadas", () => {
        mocks.isLoading = true
        renderSidebar()
        const nav = screen.getByRole("navigation", { name: "Menu principal" })
        expect(nav.getAttribute("aria-busy")).toBe("true")
        expect(nav.querySelectorAll("[aria-hidden]")).toHaveLength(6)
    })
})
