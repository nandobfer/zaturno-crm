/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ pathname: "/inicio", granted: [] as string[], area: vi.fn() }))

// O FAB do Agente Assistente (ZC-20) tem testes próprios; aqui a casca é testada sem ele.
vi.mock("@/features/assistant/components/AssistantFab", () => ({ AssistantFab: () => null }))
// Guias de primeiros passos e realce do agente (ZC-24): fora do escopo da moldura.
vi.mock("@/features/guides/components/host/GuideHost", () => ({ GuideHost: () => null }))
vi.mock("@/features/guides/components/host/AgentHighlight", () => ({ AgentHighlight: () => null }))
vi.mock("@/features/guides/components/selection/GuideSelectionMode", () => ({ GuideSelectionMode: () => null }))
vi.mock("framer-motion", () => framerMotionMock())
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: vi.fn() }) }))
vi.mock("next/link", () => ({
    default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))
vi.mock("@/features/auth/session-client", () => ({ signOut: vi.fn(), useSessionStatus: () => "authenticated" }))
vi.mock("@/features/users/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ data: { nome: "Ana", cargos: [], empresas: [] }, isLoading: false }) }))
vi.mock("@/features/users/hooks/usePermissions", () => ({
    usePermissions: () => ({ isLoading: false, canAny: (keys: readonly string[]) => keys.some((key) => mocks.granted.includes(key)) }),
}))
vi.mock("@/features/layout/components/RouteGuard", () => ({
    RouteGuard: ({ area, children }: { area: string; children: React.ReactNode }) => {
        mocks.area(area)
        return <>{children}</>
    },
}))
vi.mock("@/lib/pusher/RealtimeStatusBanner", () => ({ RealtimeStatusBanner: () => null }))
vi.mock("@/features/view-as/hooks/useViewAsShell", () => ({
    useViewAsShell: () => ({ canSimulate: false, menu: {}, currentSlug: null, needsBranch: false, chooseBranch: vi.fn() }),
}))

import { GlobalShell } from "@/features/layout/components/GlobalShell"

const companies = [
    { id: "a", slug: "agro", nome: "CRM Agro", icone: "trator", logoUrl: null },
    { id: "c", slug: "conc", nome: "CRM Concessionárias" },
]

/** Título da seção no menu aberto (botão de recolher dentro do `h2`). */
function sectionHeading(nav: HTMLElement, name: string) {
    return within(nav).queryByRole("heading", { name })
}

beforeEach(() => {
    window.innerWidth = 1280
    mocks.granted = []
    mocks.area.mockClear()
})
afterEach(cleanup)

function menu(name: string) {
    return screen.getByRole("navigation", { name })
}

describe("menu único fora do CRM (#12)", () => {
    for (const area of ["hub", "admin"] as const) {
        const navName = area === "hub" ? "Menu do início" : "Menu da administração"
        it(`${area}: Início leva ao hub, Empresas a cada CRM e Administração aos itens liberados`, () => {
            mocks.pathname = area === "hub" ? "/inicio" : "/administracao/empresas"
            mocks.granted = ["companies.view", "users.view"]
            render(
                <GlobalShell area={area} companies={companies}>
                    <p>conteúdo</p>
                </GlobalShell>,
            )
            const nav = menu(navName)
            expect(within(nav).getByRole("link", { name: /Início/ }).getAttribute("href")).toBe("/inicio")
            expect(sectionHeading(nav, "Empresas")).toBeTruthy()
            expect(within(nav).queryByText("Meus CRMs")).toBeNull()
            expect(within(nav).getByRole("link", { name: /CRM Agro/ }).getAttribute("href")).toBe("/agro")
            expect(within(nav).getByRole("link", { name: /CRM Concessionárias/ }).getAttribute("href")).toBe("/conc")
            expect(within(nav).getByText("Administração")).toBeTruthy()
            expect(within(nav).getByRole("link", { name: "Empresas" }).getAttribute("href")).toBe("/administracao/empresas")
            expect(within(nav).getByRole("link", { name: /Usuários/ }).getAttribute("href")).toBe("/administracao/usuarios")
            expect(within(nav).queryByRole("link", { name: /Auditoria/ })).toBeNull()
            expect(mocks.area).toHaveBeenCalledWith(area)
        })
    }

    it("cada empresa mostra o logo antes do nome ou, sem logo, o ícone do cadastro (prédio sem ícone)", () => {
        render(
            <GlobalShell area="hub" companies={[...companies, { slug: "loja", nome: "CRM Loja", icone: "store", logoUrl: "https://s3/logo-loja.png" }]}>
                <p>conteúdo</p>
            </GlobalShell>,
        )
        const nav = menu("Menu do início")
        const loja = within(nav).getByRole("link", { name: /CRM Loja/ })
        expect(loja.querySelector('[data-testid="sidebar-company-logo"]')!.getAttribute("src")).toBe("https://s3/logo-loja.png")
        expect(loja.querySelector("[data-icon-name]")).toBeNull()
        const agro = within(nav).getByRole("link", { name: /CRM Agro/ })
        expect(agro.querySelector('[data-testid="sidebar-company-logo"]')).toBeNull()
        expect(agro.querySelector("[data-icon-name]")!.getAttribute("data-icon-name")).toBe("tractor")
        const conc = within(nav).getByRole("link", { name: /CRM Concessionárias/ })
        expect(conc.querySelector("[data-icon-name]")!.getAttribute("data-icon-name")).toBe("building-2")
    })

    it("sem empresas, a seção Empresas some; sem acesso à administração, a seção Administração some", () => {
        render(
            <GlobalShell area="hub" companies={[]}>
                <p>conteúdo</p>
            </GlobalShell>,
        )
        const nav = menu("Menu do início")
        expect(within(nav).getByRole("link", { name: /Início/ })).toBeTruthy()
        expect(sectionHeading(nav, "Empresas")).toBeNull()
        expect(within(nav).queryByText("Administração")).toBeNull()
        expect(within(nav).queryByRole("link", { name: /Empresas/ })).toBeNull()
    })

    it("na administração, o caminho do topo começa em Administração", () => {
        mocks.pathname = "/administracao/usuarios"
        mocks.granted = ["users.view"]
        render(
            <GlobalShell area="admin" companies={companies}>
                <p>conteúdo</p>
            </GlobalShell>,
        )
        const trail = screen.getByRole("navigation", { name: /caminho|breadcrumb/i })
        expect(within(trail).getByRole("link", { name: "Administração" }).getAttribute("href")).toBe("/administracao")
    })
})
