/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ pathname: "/acme/funil", signOut: vi.fn(), push: vi.fn() }))

// O FAB do Agente Assistente (ZC-20) tem testes próprios; aqui a casca é testada sem ele.
vi.mock("@/features/assistant/components/AssistantFab", () => ({ AssistantFab: () => null }))
// Guias de primeiros passos e realce do agente (ZC-24): fora do escopo da moldura.
vi.mock("@/features/guides/components/host/GuideHost", () => ({ GuideHost: () => null }))
vi.mock("@/features/guides/components/host/AgentHighlight", () => ({ AgentHighlight: () => null }))
vi.mock("@/features/guides/components/selection/GuideSelectionMode", () => ({ GuideSelectionMode: () => null }))
vi.mock("framer-motion", () => framerMotionMock())
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, useRouter: () => ({ push: mocks.push }) }))
vi.mock("next/link", () => ({
    default: ({ children, href, ...props }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}))
vi.mock("@/features/auth/session-client", () => ({ signOut: mocks.signOut, useSessionStatus: () => "authenticated" }))
vi.mock("@/features/users/hooks/useCurrentUser", () => ({
    useCurrentUser: () => ({ data: { nome: "Ana Souza", email: "ana@acme.com", fotoUrl: "", cargos: [{ nome: "Vendedora" }, { nome: "Gerente" }], empresas: [] }, isLoading: false, refetch: vi.fn() }),
}))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ isLoading: false, canAny: () => true }) }))
vi.mock("@/features/layout/components/RouteGuard", () => ({ RouteGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock("@/lib/pusher/RealtimeStatusBanner", () => ({ RealtimeStatusBanner: () => null }))
vi.mock("@/features/view-as/hooks/useViewAsShell", () => ({
    useViewAsShell: () => ({ canSimulate: false, menu: {}, currentSlug: "acme", needsBranch: false, chooseBranch: vi.fn() }),
}))

import { AppShell } from "@/features/layout/components/AppShell"
import { PageHeader } from "@/features/layout/components/PageHeader"
import { COMPANY_AREAS, COMPANY_NAV, buildGlobalNav } from "@/features/layout/navigation"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"

afterEach(cleanup)

function renderShell(admin = false, page: React.ReactNode = <h1>Título da página</h1>) {
    return render(
        <AppShell
            area={admin ? "admin" : "company"}
            sections={admin ? buildGlobalNav([]) : COMPANY_NAV}
            areas={admin ? undefined : COMPANY_AREAS}
            basePath={admin ? "" : "/acme"}
            navLabel="Menu principal"
            company={admin ? undefined : { slug: "acme", name: "Acme", logoUrl: null }}
            homeHref={admin ? "/inicio" : "/acme/dashboard"}
        >
            {page}
        </AppShell>,
    )
}

describe("barra superior da moldura (#188)", () => {
    it("dentro de um CRM: a barra tem o símbolo e o CRM; o caminho fica no topo da tela, sem virar título", () => {
        mocks.pathname = "/acme/funil"
        renderShell()
        const topBar = screen.getByTestId("app-top-bar")
        expect(within(topBar).getByRole("link", { name: "Zaturno CRM: página inicial" }).getAttribute("href")).toBe("/")
        expect(within(topBar).getByText("Acme")).toBeTruthy()
        expect(within(topBar).queryByText("Funil de cotações")).toBeNull()
        const path = within(screen.getByRole("main")).getByRole("navigation", { name: "Caminho" })
        expect(within(path).getByRole("link", { name: "Zaturno" }).getAttribute("href")).toBe("/inicio")
        expect(within(path).getByRole("link", { name: "Acme" }).getAttribute("href")).toBe("/acme/dashboard")
        expect(within(path).getByText("Funil de cotações").getAttribute("aria-current")).toBe("page")
        expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Título da página"])
    })

    it("no detalhe, a página é link de volta à lista", () => {
        mocks.pathname = "/acme/clientes/c1"
        renderShell()
        const path = screen.getByRole("navigation", { name: "Caminho" })
        expect(within(path).getByRole("link", { name: "Clientes" }).getAttribute("href")).toBe("/acme/clientes")
    })

    it("a trilha do PageHeader entra no caminho: lista, tela de origem e o título da tela", () => {
        mocks.pathname = "/acme/campanhas/c1/clientes"
        renderShell(false, <PageHeader title="Clientes da campanha" trail={{ label: "Campanha CMP-1", href: "/acme/campanhas/c1" }} />)
        const path = screen.getByRole("navigation", { name: "Caminho" })
        expect(within(path).getByRole("link", { name: "Campanhas" }).getAttribute("href")).toBe("/acme/campanhas")
        expect(within(path).getByRole("link", { name: "Campanha CMP-1" }).getAttribute("href")).toBe("/acme/campanhas/c1")
        expect(within(path).getByText("Clientes da campanha").getAttribute("aria-current")).toBe("page")
        expect(screen.queryByRole("navigation", { name: "Trilha" })).toBeNull()
    })

    it("fora de um CRM: só o logo Zaturno, que leva à página de apresentação, e a trilha fica no cabeçalho da página", () => {
        mocks.pathname = "/administracao/integracoes/x"
        renderShell(true, <PageHeader title="ERP" trail={{ label: "Integrações", href: "/administracao/integracoes" }} />)
        expect(screen.queryByRole("navigation", { name: "Caminho" })).toBeNull()
        expect(screen.getByRole("link", { name: "Zaturno CRM: página inicial" }).getAttribute("href")).toBe("/")
        expect(within(screen.getByRole("navigation", { name: "Trilha" })).getByRole("link", { name: "Integrações" })).toBeTruthy()
    })

    it("o conteúdo tem o respiro lateral padrão do sistema (16, 24 e 32px)", () => {
        renderShell()
        const main = screen.getByRole("main")
        for (const cls of PAGE_GUTTER_X.split(" ")) expect(main.classList.contains(cls)).toBe(true)
    })

    it("sem busca; notificações aparecem esmaecidas, \"em desenvolvimento\", e a ajuda é o link \"Ajuda e treinamentos\"", () => {
        renderShell()
        expect(screen.getByRole("button", { name: "Notificações (em desenvolvimento)" }).getAttribute("aria-disabled")).toBe("true")
        expect(screen.queryByRole("button", { name: /Ajuda/ })).toBeNull()
        expect(screen.getByRole("link", { name: "Ajuda e treinamentos" })).toBeTruthy()
        expect(screen.queryByRole("button", { name: /Buscar/ })).toBeNull()
    })

    it("menu do usuário: nome e cargos na barra; Sair só nele, nunca no menu lateral", () => {
        renderShell()
        const trigger = screen.getByRole("button", { name: "Menu do usuário (Ana Souza)" })
        expect(trigger.textContent).toContain("Vendedora, Gerente")
        expect(within(screen.getByTestId("app-sidebar")).queryByRole("button", { name: "Sair" })).toBeNull()
        fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
        expect(screen.getByText("ana@acme.com")).toBeTruthy()
        expect(screen.getByRole("menuitem", { name: "Administração" }).getAttribute("href")).toBe("/administracao/empresas")
        // "Meu perfil" (#298) vem antes de "Administração".
        const items = screen.getAllByRole("menuitem").map((item) => item.textContent)
        expect(items.indexOf("Meu perfil")).toBeLessThan(items.indexOf("Administração"))
        expect(screen.getByRole("menuitem", { name: "Meu perfil" }).getAttribute("href")).toBe("/perfil")
        fireEvent.click(screen.getByRole("menuitem", { name: "Sair" }))
        expect(mocks.signOut).toHaveBeenCalled()
    })

    it("menu do usuário: tema acima de Meu perfil, com o ativo marcado, troca na hora e o menu continua aberto (ZC-18)", () => {
        document.documentElement.dataset.themeMode = "dark"
        renderShell()
        fireEvent.pointerDown(screen.getByRole("button", { name: "Menu do usuário (Ana Souza)" }), { button: 0, ctrlKey: false })
        const group = screen.getByRole("group", { name: "Tema" })
        const options = within(group).getAllByRole("menuitemradio")
        // ZC-79: só Claro e Escuro (o Claro é o visual do antigo Padrão).
        expect(options.map((option) => option.textContent)).toEqual(["Claro", "Escuro"])
        expect(options.map((option) => option.getAttribute("aria-checked"))).toEqual(["false", "true"])
        // Ordem: tema → Meu perfil.
        expect(group.compareDocumentPosition(screen.getByRole("menuitem", { name: "Meu perfil" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

        fireEvent.click(within(group).getByRole("menuitemradio", { name: "Claro" }))
        expect(document.documentElement.dataset.themeMode).toBe("light")
        expect(document.documentElement.dataset.theme).toBe("light")
        expect(document.cookie).toContain("sp-theme-mode=light")
        // Escolher o tema não fecha o menu: dá para trocar de novo na hora.
        expect(within(screen.getByRole("group", { name: "Tema" })).getByRole("menuitemradio", { name: "Claro" }).getAttribute("aria-checked")).toBe("true")
        fireEvent.click(screen.getByRole("menuitemradio", { name: "Escuro" }))
        expect(document.documentElement.dataset.themeMode).toBe("dark")
        expect(screen.getByRole("menuitemradio", { name: "Escuro" }).getAttribute("aria-checked")).toBe("true")
        expect(screen.getByRole("menuitem", { name: "Sair" })).toBeTruthy()
    })

    it("rodapé de toda página: \"Zaturno · {ano}\"", () => {
        renderShell()
        expect(screen.getByRole("contentinfo").textContent).toBe(`Zaturno · ${new Date().getFullYear()}`)
    })
})
