/** @vitest-environment happy-dom */

import React from "react"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { IntegrationDetailDto } from "@/features/integrations/types"

const mocks = vi.hoisted(() => ({
    useIntegration: vi.fn(),
    mutateAsync: vi.fn(),
    can: vi.fn(),
    refresh: vi.fn(),
    debugMode: "realtime" as "realtime" | "manual",
    layoutTags: [] as string[],
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

vi.mock("@/features/integrations/hooks/useIntegrationTestStream", () => ({
    useIntegrationTestStream: () => ({ state: "idle", start: vi.fn(async () => {}), cancel: vi.fn() }),
}))
vi.mock("@/features/integrations/hooks/useIntegrationStatusLive", () => ({ useIntegrationStatusLive: vi.fn() }))
vi.mock("next/link", () => ({ default: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a> }))
vi.mock("sonner", () => ({ toast: mocks.toast }))
// Sem rede: as abas da IA, dos provedores e do Storage consultam dados próprios e ficam carregando.
vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>()
    const pending = () => new Promise(() => {})
    return { ...actual, api: { get: pending, post: pending, patch: pending, put: pending, delete: pending } }
})
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/administracao/integracoes", useSearchParams: () => new URLSearchParams() }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/integrations/hooks/useIntegrations", () => ({
    useIntegration: mocks.useIntegration,
    useIntegrations: () => ({ data: [], isLoading: false, isError: false }),
    useUpdateIntegration: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
    integrationErrorMessage: (_e: unknown, fallback: string) => fallback,
}))
vi.mock("@/features/integrations/hooks/useIntegrationDebugLogs", () => ({
    useIntegrationDebugLogs: () => ({ mode: mocks.debugMode, loading: false, error: null, refresh: mocks.refresh }),
}))
vi.mock("@/features/integrations/components/explorer/IntegrationExplorer", () => ({
    IntegrationExplorer: ({ swaggerUrl, onBack, actions }: { swaggerUrl: string; onBack: () => void; actions?: React.ReactNode }) => (
        <div data-testid="explorer">
            {swaggerUrl}
            {actions}
            <button type="button" onClick={onBack}>
                Voltar ao formulário
            </button>
        </div>
    ),
}))
vi.mock("@/features/integrations/components/tema/ThemeSettingsCard", () => ({ ThemeSettingsCard: () => <div data-testid="theme-settings-card" /> }))
vi.mock("@/features/integrations/components/IntegrationConsole", () => ({
    SEARCH_HIGHLIGHT_LIMIT: 1000,
    IntegrationConsole: React.forwardRef(function Console() {
        return <div data-testid="console" />
    }),
}))
vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "layout"])
    const passthrough = (tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            if ("layout" in props) mocks.layoutTags.push(tag)
            const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
            return React.createElement(tag, domProps, children)
        }
    return {
        AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        animate: () => Object.assign(Promise.resolve(), { stop: () => {} }),
        useReducedMotion: () => false,
        // Componente estável por tag: um novo a cada acesso remontaria a árvore a cada render.
        motion: new Proxy({} as Record<string, ReturnType<typeof passthrough>>, {
            get: (cache, tag: string) => (cache[tag] ??= passthrough(tag)),
        }),
    }
})

import { IntegrationDetailPage } from "@/features/integrations/components/IntegrationDetailPage"
import { generateApiToken } from "@/features/integrations/components/TokenField"
import { DEBUG_DISABLED_REASON } from "@/features/integrations/components/IntegrationList"

const detail = (overrides: Partial<IntegrationDetailDto> = {}): IntegrationDetailDto => ({
    id: "smtp",
    name: "SMTP",
    description: "E-mails",
    environment: "interno",
    debugMode: false,
    publicValues: { host: "smtp.a.com", port: 587, user: "", from: "" },
    secrets: {},
    encryptionKeyConfigured: true,
    stored: true,
    health: { status: "ok" },
    canEdit: true,
    swaggerUrl: null,
    canExplore: true,
    explorerAuth: null,
    ...overrides,
})

/** Largura da tela: `narrow` casa `(max-width: 1279px)` (logs na janela); senão, coluna ao lado do formulário. */
function setViewport(narrow: boolean) {
    window.matchMedia = ((query: string) => ({
        matches: query === "(max-width: 1279px)" ? narrow : false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
}

const withDebug = () => mocks.useIntegration.mockReturnValue({ data: detail({ debugMode: true }), isLoading: false, isError: false })
const openLogs = () => fireEvent.click(screen.getByRole("button", { name: "Abrir logs de debug" }))

beforeEach(() => {
    vi.clearAllMocks()
    setViewport(false)
    mocks.can.mockReturnValue(true)
    mocks.debugMode = "realtime"
    mocks.layoutTags = []
    mocks.useIntegration.mockReturnValue({ data: detail(), isLoading: false, isError: false })
    mocks.mutateAsync.mockImplementation(async () => detail())
})

describe("IntegrationDetailPage", () => {
    it("sem debug ligado, não há botão de testar conexão (o teste fica na barra do debug)", () => {
        render(<IntegrationDetailPage id="smtp" />)
        expect(screen.queryByRole("button", { name: /Testar conexão/ })).toBeNull()
    })

    it("rodapé: Salvar e Desfazer desabilitados sem alterações e habilitados após editar", () => {
        render(<IntegrationDetailPage id="smtp" />)
        const salvar = screen.getByRole("button", { name: /Salvar/ })
        const desfazer = screen.getByRole("button", { name: /Desfazer/ })
        expect(salvar.hasAttribute("disabled")).toBe(true)
        expect(desfazer.hasAttribute("disabled")).toBe(true)

        fireEvent.change(screen.getByLabelText(/^Host/), { target: { value: "smtp.b.com" } })
        expect(salvar.hasAttribute("disabled")).toBe(false)

        fireEvent.click(desfazer)
        expect((screen.getByLabelText(/^Host/) as HTMLInputElement).value).toBe("smtp.a.com")
        expect(salvar.hasAttribute("disabled")).toBe(true)
    })

    it("salvar envia somente o que mudou", async () => {
        render(<IntegrationDetailPage id="smtp" />)
        fireEvent.change(screen.getByLabelText(/^Host/), { target: { value: "smtp.c.com" } })
        await act(async () => {
            fireEvent.click(screen.getByRole("button", { name: /Salvar/ }))
        })
        expect(mocks.mutateAsync).toHaveBeenCalledWith({ publicValues: { host: "smtp.c.com" } })
    })

    it("somente-leitura não mostra o rodapé", () => {
        mocks.can.mockReturnValue(false)
        render(<IntegrationDetailPage id="smtp" />)
        expect(screen.queryByRole("button", { name: /Salvar/ })).toBeNull()
    })

    it("debug ligado: barra com tempo real e Atualizar, que busca os eventos novos", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        expect(screen.getByText("Tempo real")).toBeTruthy()
        expect(screen.queryByRole("button", { name: /Recarregar/ })).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Atualizar" }))
        expect(mocks.refresh).toHaveBeenCalled()
    })

    it("regressão: nenhum elemento da página usa projeção de layout (tela em branco ao navegar)", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        expect(mocks.layoutTags).toEqual([])
    })

    it("debug ocupa a altura visível do contêiner rolável", () => {
        const observers: Array<() => void> = []
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(cb: () => void) {
                    observers.push(cb)
                }
                observe() {}
                unobserve() {}
                disconnect() {}
            },
        )
        mocks.useIntegration.mockReturnValue({ data: detail({ debugMode: true }), isLoading: false, isError: false })
        const scroller = document.createElement("main")
        scroller.style.overflowY = "auto"
        scroller.style.paddingTop = "24px"
        scroller.style.paddingBottom = "24px"
        Object.defineProperty(scroller, "clientHeight", { value: 900 })
        document.body.appendChild(scroller)

        render(<IntegrationDetailPage id="smtp" />, { container: scroller.appendChild(document.createElement("div")) })
        openLogs()
        act(() => observers.forEach((cb) => cb()))

        expect(screen.getByTestId("integration-debug-panel").style.height).toBe("852px")
        vi.unstubAllGlobals()
        scroller.remove()
    })

    it("maximizar redimensiona só o Card (o aside fica como placeholder, terminal não remonta); Esc restaura", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        const panel = screen.getByTestId("integration-debug-panel")
        const consoleBefore = screen.getByTestId("console")

        fireEvent.click(screen.getByRole("button", { name: "Maximizar" }))
        const card = panel.firstElementChild as HTMLElement
        expect(card.style.position).toBe("fixed")
        expect(card.style.zIndex).toBe("10")
        expect(panel.style.position).toBe("")
        expect(screen.getByTestId("console")).toBe(consoleBefore)
        expect(screen.getByText("Logs")).toBeTruthy()

        act(() => (screen.getByLabelText("Buscar nos logs") as HTMLInputElement).focus())
        fireEvent.keyDown(window, { key: "Escape" })
        expect(screen.getByRole("button", { name: "Maximizar" })).toBeTruthy()
    })

    it("sem Pusher, o indicador informa que não há tempo real", () => {
        mocks.debugMode = "manual"
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        expect(screen.getByText("Sem tempo real")).toBeTruthy()
    })
})

describe("IntegrationDetailPage — botão de logs de debug no cabeçalho", () => {
    const grid = () => screen.getByRole("heading", { level: 1 }).closest("form")!.parentElement as HTMLElement

    it("debug ligado: os logs começam fechados e a grade tem uma coluna só", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
        expect(grid().className).not.toContain("xl:grid-cols")
        const toggle = screen.getByRole("button", { name: "Abrir logs de debug" })
        expect(toggle.getAttribute("aria-expanded")).toBe("false")
    })

    it("o botão mostra e esconde a coluna de logs, com aria-expanded/aria-controls coerentes", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        const panel = screen.getByTestId("integration-debug-panel")
        const toggle = screen.getByRole("button", { name: "Fechar logs de debug" })
        expect(toggle.getAttribute("aria-expanded")).toBe("true")
        expect(toggle.getAttribute("aria-controls")).toBe(panel.id)
        expect(grid().className).toContain("xl:grid-cols")

        fireEvent.click(toggle)
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
        expect(screen.getByRole("button", { name: "Abrir logs de debug" }).getAttribute("aria-expanded")).toBe("false")
    })

    it("o X da barra dos logs fecha a coluna", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        fireEvent.click(screen.getByRole("button", { name: "Fechar" }))
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
    })

    it("debug desligado: o botão existe, desabilitado, com o motivo", () => {
        render(<IntegrationDetailPage id="smtp" />)
        const toggle = screen.getByRole("button", { name: "Abrir logs de debug" })
        expect(toggle.hasAttribute("disabled")).toBe(true)
        expect(screen.getByLabelText(DEBUG_DISABLED_REASON).contains(toggle)).toBe(true)
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
    })

    it("desligar o debug com os logs abertos fecha a coluna", () => {
        withDebug()
        const view = render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        mocks.useIntegration.mockReturnValue({ data: detail({ debugMode: false }), isLoading: false, isError: false })
        view.rerender(<IntegrationDetailPage id="smtp" />)
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
    })

    it("tela estreita: o botão abre os logs na janela, não na coluna", () => {
        setViewport(true)
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
        expect(screen.getByRole("button", { name: "Fechar logs de debug", hidden: true }).hasAttribute("aria-controls")).toBe(false)
        const dialog = screen.getByRole("dialog")
        expect(within(dialog).getByTestId("console")).toBeTruthy()
    })

    it("modo explorador: o botão segue na barra do explorador e abre os logs", () => {
        mocks.useIntegration.mockReturnValue({
            data: detail({ debugMode: true, swaggerUrl: "https://api.exemplo.com/docs" }),
            isLoading: false,
            isError: false,
        })
        render(<IntegrationDetailPage id="smtp" />)
        fireEvent.click(screen.getByRole("button", { name: /Explorar/ }))
        const explorer = screen.getByTestId("explorer")
        fireEvent.click(within(explorer).getByRole("button", { name: "Abrir logs de debug" }))
        expect(screen.getByTestId("integration-debug-panel")).toBeTruthy()
        fireEvent.click(within(explorer).getByRole("button", { name: "Fechar logs de debug" }))
        expect(screen.queryByTestId("integration-debug-panel")).toBeNull()
    })

    it.each(["ai", "ai_gemini", "storage_s3"] as const)("o botão também está no cabeçalho da página %s", (id) => {
        mocks.useIntegration.mockReturnValue({ data: detail({ id, debugMode: true }), isLoading: false, isError: false })
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        render(
            <QueryClientProvider client={client}>
                <IntegrationDetailPage id={id} />
            </QueryClientProvider>,
        )
        openLogs()
        expect(screen.getByTestId("integration-debug-panel")).toBeTruthy()
    })

    it("fechar a coluna maximizada restaura: ao reabrir, volta sem maximizar", () => {
        withDebug()
        render(<IntegrationDetailPage id="smtp" />)
        openLogs()
        fireEvent.click(screen.getByRole("button", { name: "Maximizar" }))
        fireEvent.click(screen.getByRole("button", { name: "Fechar logs de debug" }))
        openLogs()
        expect(screen.getByRole("button", { name: "Maximizar" })).toBeTruthy()
        const card = screen.getByTestId("integration-debug-panel").firstElementChild as HTMLElement
        expect(card.style.position).toBe("")
    })
})

describe("generateApiToken", () => {
    it("gera 64 caracteres hexadecimais diferentes a cada chamada", () => {
        const a = generateApiToken()
        expect(a).toMatch(/^[0-9a-f]{64}$/)
        expect(generateApiToken()).not.toBe(a)
    })

    describe("Documentação Swagger (OpenAPI)", () => {
        const explorar = () => screen.getByRole("button", { name: /Explorar/ })

        it("campo fora dos públicos/privados, com a descrição OpenAPI 3.x; Explorar exige URL salva", () => {
            render(<IntegrationDetailPage id="smtp" />)
            expect(screen.getByText("Documentação da API")).toBeTruthy()
            expect(screen.getByText(/OpenAPI 3\.x \(JSON\).*Outros formatos não são aceitos/)).toBeTruthy()
            expect(explorar().hasAttribute("disabled")).toBe(true)
        })

        it("URL digitada e não salva: Explorar continua desabilitado e Salvar envia swaggerUrl", async () => {
            render(<IntegrationDetailPage id="smtp" />)
            fireEvent.change(screen.getByLabelText(/Documentação Swagger/), { target: { value: "https://api.exemplo.com/openapi.json" } })
            expect(explorar().hasAttribute("disabled")).toBe(true)
            await act(async () => {
                fireEvent.click(screen.getByRole("button", { name: /Salvar/ }))
            })
            expect(mocks.mutateAsync).toHaveBeenCalledWith({ swaggerUrl: "https://api.exemplo.com/openapi.json" })
        })

        it("sem a permissão explore, Explorar fica desabilitado mesmo com URL salva", () => {
            mocks.useIntegration.mockReturnValue({
                data: detail({ swaggerUrl: "https://api.exemplo.com/docs", canExplore: false }),
                isLoading: false,
                isError: false,
            })
            render(<IntegrationDetailPage id="smtp" />)
            expect(explorar().hasAttribute("disabled")).toBe(true)
        })

        it("Tema (sem chave de explorar): sem o card Documentação da API, com o card do tema", () => {
            mocks.useIntegration.mockReturnValue({ data: detail({ id: "tema", name: "Tema", publicValues: {} }), isLoading: false, isError: false })
            render(<IntegrationDetailPage id="tema" />)
            expect(screen.queryByText("Documentação da API")).toBeNull()
            expect(screen.getByTestId("theme-settings-card")).toBeTruthy()
        })

        it("Explorar troca o formulário pelo explorador e Voltar restaura", () => {
            mocks.useIntegration.mockReturnValue({
                data: detail({ swaggerUrl: "https://api.exemplo.com/docs" }),
                isLoading: false,
                isError: false,
            })
            render(<IntegrationDetailPage id="smtp" />)
            fireEvent.click(explorar())
            expect(screen.getByTestId("explorer").textContent).toContain("https://api.exemplo.com/docs")
            expect(screen.queryByText("Documentação da API")).toBeNull()
            fireEvent.click(screen.getByRole("button", { name: "Voltar ao formulário" }))
            expect(screen.queryByTestId("explorer")).toBeNull()
            expect(screen.getByText("Documentação da API")).toBeTruthy()
        })
    })
})
