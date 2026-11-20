/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({
    signOut: vi.fn(),
    stop: vi.fn(),
    viewAsState: null as null | { viewAs: Record<string, unknown>; label: { alvo: string; escolha?: string } },
    canSimulate: false,
    status: "authenticated" as "loading" | "authenticated" | "unauthenticated",
}))

vi.mock("framer-motion", () => framerMotionMock())
// A barra superior compartilhada tem o botão "Ajuda e treinamentos", que usa o roteador.
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/features/auth/session-client", () => ({ signOut: mocks.signOut, useSessionStatus: () => mocks.status }))
vi.mock("@nandobfer/perfix/react", () => ({
    useViewAs: () => ({ state: mocks.viewAsState, viewAs: mocks.viewAsState?.viewAs ?? null, isSimulating: mocks.viewAsState !== null, stop: mocks.stop }),
}))
vi.mock("@/features/view-as/hooks/useViewAsShell", () => ({
    useViewAsShell: () => ({ canSimulate: mocks.canSimulate, menu: {}, currentSlug: null, needsBranch: false, chooseBranch: vi.fn() }),
}))
vi.mock("@/features/view-as/components/ViewAsSelector", () => ({
    ViewAsSelector: () => <button type="button">Visualizar como</button>,
}))
vi.mock("@/features/layout/components/topbar/UserMenu", () => ({
    UserMenu: () => <button type="button">Menu do usuário</button>,
}))
vi.mock("@/features/layout/components/CompanySwitcher", () => ({ CompanySwitcher: () => null }))

import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"
import { NoCompanyAccess } from "@/features/auth/components/NoCompanyAccess"
import NotFound from "@/app/not-found"

const screens = [
    ["Nenhum CRM liberado", () => <NoCompanyAccess />],
    ["Acesso não liberado", () => <AccessNotGranted />],
    ["Página não encontrada", () => <NotFound />],
] as const

beforeEach(() => {
    mocks.status = "authenticated"
    mocks.viewAsState = null
    mocks.canSimulate = false
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe("telas de bloqueio conectadas (#225)", () => {
    it.each(screens)("%s: cabeçalho padrão e, no corpo, só o aviso e Sair", (title, ui) => {
        render(ui())
        expect(screen.getByTestId("blocked-top-bar")).toBeTruthy()
        expect(screen.getByRole("button", { name: "Menu do usuário" })).toBeTruthy()
        expect(screen.getByRole("heading", { name: title })).toBeTruthy()
        expect(screen.getByRole("button", { name: "Sair" })).toBeTruthy()
        expect(screen.queryByText(/Você entrou como/)).toBeNull()
        expect(screen.queryByText("ana@example.com")).toBeNull()
        expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull()
        expect(screen.queryByRole("link", { name: "Ir para a administração" })).toBeNull()
        expect(screen.queryByRole("link", { name: "Voltar para o início" })).toBeNull()
        expect(screen.queryByRole("button", { name: "Abrir menu" })).toBeNull()
    })

    it("Nenhum CRM liberado: o texto do aviso", () => {
        render(<NoCompanyAccess />)
        expect(screen.getByText("Você ainda não tem acesso a nenhum CRM. Fale com o administrador do grupo.")).toBeTruthy()
    })

    it("Sair encerra a sessão e leva ao login", () => {
        render(<NoCompanyAccess />)
        fireEvent.click(screen.getByRole("button", { name: "Sair" }))
        expect(mocks.signOut).toHaveBeenCalled()
    })

    it("administrador real vê o seletor 'Visualizar como' no cabeçalho; os demais, não", () => {
        const { unmount } = render(<NoCompanyAccess />)
        expect(screen.queryByRole("button", { name: "Visualizar como" })).toBeNull()
        unmount()
        mocks.canSimulate = true
        render(<NoCompanyAccess />)
        expect(screen.getByRole("button", { name: "Visualizar como" })).toBeTruthy()
    })

    it("simulando: a faixa do cabeçalho mostra o alvo e 'Sair da simulação' encerra a simulação", () => {
        mocks.canSimulate = true
        mocks.viewAsState = { viewAs: { tipo: "cargo", roleId: "r1" }, label: { alvo: "Diretoria" } }
        render(<NoCompanyAccess />)
        expect(screen.getByRole("status").textContent).toContain("Visualizando como Diretoria")
        fireEvent.click(screen.getByRole("button", { name: "Sair da simulação" }))
        expect(mocks.stop).toHaveBeenCalled()
    })
})

describe("404 desconectada", () => {
    it("sem cabeçalho e sem Sair, só 'Voltar para o início'", () => {
        mocks.status = "unauthenticated"
        render(<NotFound />)
        expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeTruthy()
        expect(screen.getByText("Não encontramos o endereço solicitado.")).toBeTruthy()
        expect(screen.getByRole("link", { name: "Voltar para o início" }).getAttribute("href")).toBe("/")
        expect(screen.queryByTestId("blocked-top-bar")).toBeNull()
        expect(screen.queryByRole("button", { name: "Sair" })).toBeNull()
    })
})
