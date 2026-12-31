/** @vitest-environment happy-dom */
import { afterEach, describe, it, expect, vi } from "vitest"
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { tabRouter } from "../../helpers/tab-route"
import { Panel } from "@/features/marketing/components/dashboard/Panel"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
const get = vi.hoisted(() => vi.fn())
vi.mock("next/navigation", async () => (await import("../../helpers/tab-route")).nextNavigationMock())
vi.mock("@/lib/api", () => ({ api: { get }, apiErrorMessage: () => "Confira o acesso" }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => false }) }))
vi.mock("@/features/companies/hooks/useCompanySlug", () => ({ useCompanySlug: () => "acme" }))
vi.mock("@/lib/pusher/useCompanyRealtime", () => ({ useCompanyRealtime: vi.fn() }))
vi.mock("framer-motion", async () => (await import("../../helpers/framer-motion")).framerMotionMock())
afterEach(() => {
    cleanup()
    get.mockReset()
})
function mount() {
    tabRouter.reset("/acme/marketing/visao-geral?criterio=ultima")
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <Panel slug="acme" />
        </QueryClientProvider>,
    )
}
const response = {
    data: {
        success: true,
        data: {
            coverage: {},
            totais: { leads: 0, vendas: 0, conversao: null, desconhecida: null, qualificados: null, demonstracoes: null, semAtendimento: null },
            origens: [],
            campanhas: [],
            evolucao: [],
            leads: [],
            envios: [],
            resumo: [],
            total: 0,
            corte: "2026-12-30T12:00Z",
            page: 1,
            limit: 25,
        },
    },
}
describe("Marketing", () => {
    it("mostra falha e interrupção no horário de Brasília no histórico", async () => {
        const base = { inicio: "2026-12-21", fim: "2026-12-27", coletaInicio: "2026-12-28T09:00Z" }
        const items = [
            { ...base, id: "1", estado: "interrompida", fimTentativa: "2026-12-28T09:12Z" },
            { ...base, id: "2", estado: "erro", fimTentativa: "2026-12-28T09:17Z" },
        ]
        get.mockResolvedValue({ data: { success: true, data: { ...response.data.data, items, resultados: [], total: 2 } } })
        mount()
        await screen.findByText("Cobertura dos dados")
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Reconciliação" }), { button: 0 })
        await screen.findByText(/Interrupção: .*06:12/)
        expect(screen.getByText(/Falha: .*06:17/)).toBeTruthy()
        expect(screen.queryByText(/Aguardando conclusão/)).toBeNull()
    })
    it("reconsulta o mesmo recorte na reconexão sem contar uma segunda abertura", async () => {
        get.mockResolvedValue(response)
        mount()
        await screen.findByText("Cobertura dos dados")
        const handlers = vi.mocked(useCompanyRealtime).mock.calls.at(-1)![0]
        handlers["pusher:subscription_succeeded"]({})
        await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
        expect(get.mock.calls[1][1].params).toMatchObject({ criterio: "ultima", interacao: "automatica" })
    })
    it("preserva o critério no diagnóstico sem mostrar receita sem permissão", async () => {
        get.mockResolvedValue(response)
        mount()
        await screen.findByText("Cobertura dos dados")
        expect(screen.queryByText(/Receita/)).toBeNull()
        expect(screen.getAllByText("Não configurado")).toHaveLength(2)
        fireEvent.mouseDown(screen.getByRole("tab", { name: "Diagnóstico" }), { button: 0 })
        await waitFor(() => expect(tabRouter.path).toBe("/acme/marketing/diagnostico"))
        expect(location.search).toContain("criterio=ultima")
        await screen.findByText("Diagnóstico de envios")
        expect(get).toHaveBeenCalledWith("/acme/marketing/diagnostics", expect.objectContaining({ params: expect.objectContaining({ criterio: "ultima" }) }))
    })
    it("oferece nova tentativa depois de erro", async () => {
        get.mockRejectedValueOnce(new Error()).mockResolvedValue(response)
        mount()
        fireEvent.click(await screen.findByRole("button", { name: /Tentar novamente/i }))
        await screen.findByText("Cobertura dos dados")
    })
})
