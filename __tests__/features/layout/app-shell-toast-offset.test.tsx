/** @vitest-environment happy-dom */

import React from "react"
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

// O FAB do Agente Assistente (ZC-20) tem testes próprios; aqui a casca é testada sem ele.
vi.mock("@/features/assistant/components/AssistantFab", () => ({ AssistantFab: () => null }))
// Guias de primeiros passos e realce do agente (ZC-24): fora do escopo da moldura.
vi.mock("@/features/guides/components/host/GuideHost", () => ({ GuideHost: () => null }))
vi.mock("@/features/guides/components/host/AgentHighlight", () => ({ AgentHighlight: () => null }))
vi.mock("@/features/guides/components/selection/GuideSelectionMode", () => ({ GuideSelectionMode: () => null }))
vi.mock("framer-motion", () => framerMotionMock())
vi.mock("next/navigation", () => ({ usePathname: () => "/acme/dashboard", useRouter: () => ({ push: vi.fn() }) }))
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
import { Toaster } from "@/components/ui/toast"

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

/** Borda inferior simulada do topo (faixa "Visualizar como" + barra). */
let topBarBottom = 56
let resizeCallbacks: Array<() => void> = []

class ResizeObserverStub {
    constructor(private readonly callback: () => void) {}
    observe() {
        resizeCallbacks.push(this.callback)
    }
    disconnect() {
        resizeCallbacks = resizeCallbacks.filter((cb) => cb !== this.callback)
    }
}

const toastTop = () => document.documentElement.style.getPropertyValue("--app-toast-top")

beforeEach(() => {
    window.innerWidth = 1280
    topBarBottom = 56
    resizeCallbacks = []
    vi.stubGlobal("ResizeObserver", ResizeObserverStub)
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const bottom = this.dataset.testid === "app-top-bar" ? topBarBottom : 0
        return { top: 0, left: 0, right: 0, bottom, width: 0, height: bottom, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
})
afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.documentElement.style.removeProperty("--app-toast-top")
})

describe("Avisos abaixo da barra superior", () => {
    it("a casca grava a distância do topo dos avisos logo abaixo da barra", () => {
        renderShell()
        expect(toastTop()).toBe("64px")
    })

    it("acompanha a faixa \"Visualizar como\" que empurra a barra para baixo", () => {
        renderShell()
        topBarBottom = 85
        act(() => resizeCallbacks.forEach((cb) => cb()))
        expect(toastTop()).toBe("93px")
    })

    it("remove a variável ao sair da casca (telas sem barra voltam ao padrão)", () => {
        const { unmount } = renderShell()
        unmount()
        expect(toastTop()).toBe("")
    })

    it("o Toaster usa a variável no desktop e no celular, com margens laterais", async () => {
        render(<Toaster richColors position="top-right" />)
        // O sonner só monta a lista (com as variáveis de posição) quando há aviso.
        await act(async () => {
            toast.success("Cliente cadastrado")
        })
        const toaster = await waitFor(() => {
            const el = document.querySelector<HTMLElement>("[data-sonner-toaster]")
            if (!el) throw new Error("sem aviso")
            return el
        })
        expect(toaster.getAttribute("data-y-position")).toBe("top")
        expect(toaster.getAttribute("data-x-position")).toBe("right")
        expect(toaster.style.getPropertyValue("--offset-top")).toBe("var(--app-toast-top, 24px)")
        expect(toaster.style.getPropertyValue("--mobile-offset-top")).toBe("var(--app-toast-top, 16px)")
        expect(toaster.style.getPropertyValue("--mobile-offset-left")).toBe("12px")
        expect(toaster.style.getPropertyValue("--mobile-offset-right")).toBe("12px")
    })
})
