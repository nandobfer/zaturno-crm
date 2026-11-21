/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({
    pathname: "/acme/dashboard",
    granted: [] as string[],
    realIsAdministrator: false,
    isSimulating: false,
    stop: vi.fn(),
}))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }))
vi.mock("@nandobfer/perfix/react", () => ({
    useViewAs: () => ({ state: null, isSimulating: mocks.isSimulating, stop: mocks.stop }),
}))
vi.mock("@/features/users/hooks/usePermissions", () => ({
    usePermissions: () => ({
        isLoading: false,
        realIsAdministrator: mocks.realIsAdministrator,
        canAny: (keys: readonly string[]) => keys.some((key) => mocks.granted.includes(key)),
    }),
}))

import { RouteGuard } from "@/features/layout/components/RouteGuard"
import { SwitchViewContext } from "@/features/layout/components/switch-view-context"

function renderGuard(area: "company" | "admin", onSwitchView: (() => void) | null = null) {
    return render(
        <SwitchViewContext.Provider value={onSwitchView}>
            <RouteGuard area={area}>
                <p>Conteúdo</p>
            </RouteGuard>
        </SwitchViewContext.Provider>,
    )
}

beforeEach(() => {
    mocks.pathname = "/acme/dashboard"
    mocks.granted = []
    mocks.realIsAdministrator = false
    mocks.isSimulating = false
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe("RouteGuard: aviso de acesso negado (#225)", () => {
    it("com permissão mostra a tela", () => {
        mocks.granted = ["dashboard.view"]
        renderGuard("company")
        expect(screen.getByText("Conteúdo")).toBeTruthy()
        expect(screen.queryByText("Acesso negado")).toBeNull()
    })

    it("regressão: sem dashboard.view, 'Retornar para a Home' leva à primeira tela permitida, não ao próprio Dashboard", () => {
        mocks.granted = ["funnel.view"]
        renderGuard("company")
        expect(screen.getByRole("heading", { name: "Acesso negado" })).toBeTruthy()
        expect(screen.queryByText("Conteúdo")).toBeNull()
        expect(screen.getByRole("link", { name: "Retornar para a Home" }).getAttribute("href")).toBe("/acme/funil")
        expect(screen.queryByRole("button", { name: "Trocar tipo de visualização" })).toBeNull()
    })

    it("sem nenhuma tela permitida, 'Retornar para a Home' vai ao início em vez da tela atual", () => {
        renderGuard("company")
        expect(screen.getByRole("link", { name: "Retornar para a Home" }).getAttribute("href")).toBe("/inicio")
    })

    it("administração: volta para a primeira tela da administração liberada", () => {
        mocks.pathname = "/administracao/empresas"
        mocks.granted = ["roles.view"]
        renderGuard("admin")
        expect(screen.getByRole("link", { name: "Retornar para a Home" }).getAttribute("href")).toBe("/administracao/perfis")
    })

    it("administrador real simulando: 'Trocar tipo de visualização' abre o seletor e 'Sair da simulação' encerra", () => {
        mocks.realIsAdministrator = true
        mocks.isSimulating = true
        const onSwitchView = vi.fn()
        renderGuard("company", onSwitchView)
        expect(screen.queryByRole("link", { name: "Retornar para a Home" })).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Trocar tipo de visualização" }))
        expect(onSwitchView).toHaveBeenCalled()
        fireEvent.click(screen.getByRole("button", { name: "Sair da simulação" }))
        expect(mocks.stop).toHaveBeenCalled()
    })

    it("sem o seletor disponível (fora da casca), mesmo o administrador real recebe 'Retornar para a Home'", () => {
        mocks.realIsAdministrator = true
        mocks.granted = ["clients.view"]
        renderGuard("company", null)
        expect(screen.getByRole("link", { name: "Retornar para a Home" }).getAttribute("href")).toBe("/acme/clientes")
    })
})
