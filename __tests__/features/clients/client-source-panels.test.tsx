/** @vitest-environment happy-dom */

import React from "react"
import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ can: vi.fn(), status: vi.fn(), purchases: vi.fn(), summary: vi.fn(), credit: vi.fn(), fleet: vi.fn() }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/clients/hooks/useSourceStatus", () => ({ useSourceStatus: () => ({ data: mocks.status() }) }))
vi.mock("@/features/clients/hooks/useClientPanels", () => ({
    useClientPurchases: () => mocks.purchases(),
    useClientPurchaseSummary: () => mocks.summary(),
    useClientCredit: () => mocks.credit(),
    useClientFleet: () => mocks.fleet(),
}))
vi.mock("framer-motion", () => {
    const passthrough = (tag: string) =>
        function Motion({ children, initial: _i, animate: _a, exit: _e, transition: _t, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            return React.createElement(tag, props, children)
        }
    return { AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, motion: new Proxy({}, { get: (_t, tag: string) => passthrough(tag) }) }
})

import { ClientSourcePanels } from "@/features/clients/components/source-panels/ClientSourcePanels"

const erpStatus = { ativo: true, estado: "ok", mensagem: null, falha: null, sincronizadoEm: null, verificadoEm: null, fonte: "ERP", legenda: "ERP · dado de ontem", paineis: ["compras", "credito", "frota"] }
const ok = <T,>(data: T) => ({ data, isLoading: false, error: null, refetch: vi.fn() })

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(true)
    mocks.status.mockReturnValue(erpStatus)
    mocks.summary.mockReturnValue(ok({ vinculado: true, meses: 12, total: 9280.5, notas: 2, ultimaCompra: "2026-09-28T00:00:00.000Z", maisComprados: [{ codigo: "443664", descricao: "PNEU 295/80R22.5 X MULTI Z+", quantidade: 4, valor: 9200, ultima: "2026-09-28T00:00:00.000Z" }] }))
    mocks.purchases.mockReturnValue({
        ...ok({ pages: [{ vinculado: true, nextOffset: 20, itens: [{ data: "2026-09-28T00:00:00.000Z", loja: "1/23", filial: "Cascavel", nota: "555", tipo: "item", codigo: "9", codigoFabricante: "443664", descricao: "PNEU 295/80R22.5 X MULTI Z+", quantidade: 4, valor: 9200 }] }] }),
        hasNextPage: true,
        isFetchingNextPage: false,
        fetchNextPage: vi.fn(),
    })
    mocks.fleet.mockReturnValue(ok({ vinculado: true, total: 15, modelos: [{ modelo: "ACTROS 2651", quantidade: 12, anoMin: 2019, anoMax: 2023 }, { modelo: null, quantidade: 3, anoMin: null, anoMax: null }] }))
    mocks.credit.mockReturnValue(ok({ vinculado: true, limite: 50000, limiteValidoAte: "2027-03-01T00:00:00.000Z", situacao: "Aprovado", bloqueio: "Crédito suspenso", creditoSuspenso: true, vencidos: { quantidade: 2, valor: 3100.4, desde: "2026-07-10T00:00:00.000Z" }, aVencer: { quantidade: 0, valor: 0, proximo: null } }))
})

describe("painéis da fonte na ficha", () => {
    it("mostram resumo, mais comprados, últimas compras (data do ERP sem cair no dia anterior) e crédito com vencidos em destaque", () => {
        render(<ClientSourcePanels clientId="c1" />)
        expect(screen.getByText("Histórico de compras")).toBeTruthy()
        expect(screen.getAllByText("28/09/2026").length).toBeGreaterThan(0)
        expect(screen.getByText("O que mais compra (12 meses)")).toBeTruthy()
        expect(screen.getByText(/Cascavel · NF 555/)).toBeTruthy()
        expect(screen.getByRole("button", { name: "Carregar mais" })).toBeTruthy()
        expect(screen.getByText("Crédito do cliente")).toBeTruthy()
        expect(screen.getByText(/^2 · R\$\s?3\.100,40$/)).toBeTruthy()
        expect(screen.getByText("Vencido desde 10/07/2026")).toBeTruthy()
        expect(screen.getByText("Aprovado")).toBeTruthy()
        expect(screen.getByText("Crédito suspenso").closest("div")!.className).toContain("bg-danger")
    })

    it("sem compra nos 12 meses: Última compra vem da lista de 24 meses; limite zerado é \"Nenhum\", não \"Sem limite\"", () => {
        mocks.summary.mockReturnValue(ok({ vinculado: true, meses: 12, total: 0, notas: 0, ultimaCompra: null, maisComprados: [] }))
        mocks.purchases.mockReturnValue({ ...ok({ pages: [{ vinculado: true, nextOffset: null, itens: [{ data: "2025-01-21T00:00:00.000Z", loja: "1/20", filial: "Mirassol", nota: "5886", tipo: "servico", codigo: "1", codigoFabricante: null, descricao: "ALINHAMENTO EIXO DIANTEIRO", quantidade: 1, valor: 130 }] }] }), hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() })
        mocks.credit.mockReturnValue(ok({ vinculado: true, limite: 0, limiteValidoAte: null, situacao: "Não aprovado", bloqueio: "Consultar antes de vender", creditoSuspenso: false, vencidos: { quantidade: 0, valor: 0, desde: null }, aVencer: { quantidade: 0, valor: 0, proximo: null } }))
        render(<ClientSourcePanels clientId="c1" />)
        expect(screen.getByText("Última compra").nextElementSibling!.textContent).toBe("21/01/2025")
        expect(screen.getByText("Limite de crédito").parentElement!.textContent).toContain("Nenhum")
        expect(screen.queryByText("Sem limite")).toBeNull()
    })

    it("frota: total conhecido pelo grupo, modelos com anos e o não informado por último; sem veículo, aviso", () => {
        mocks.can.mockImplementation((key: string) => key === "clients.view")
        const { rerender } = render(<ClientSourcePanels clientId="c1" />)
        expect(screen.queryByText("Histórico de compras")).toBeNull()
        expect(screen.getByText(/veículos conhecidos/).parentElement!.textContent).toContain("15 veículos conhecidos pelo grupo")
        expect(screen.getByText("ACTROS 2651")).toBeTruthy()
        expect(screen.getByText("2019–2023")).toBeTruthy()
        expect(screen.getByText("Modelo não informado")).toBeTruthy()

        mocks.fleet.mockReturnValue(ok({ vinculado: true, total: 0, modelos: [] }))
        rerender(<ClientSourcePanels clientId="c1" />)
        expect(screen.getByText(/Nenhum veículo deste cliente/)).toBeTruthy()
    })

    it("cada cartão segue a própria permissão; empresa sem fonte com painéis não vê nada", () => {
        mocks.can.mockImplementation((key: string) => key === "clients.purchases.view")
        const { container, rerender } = render(<ClientSourcePanels clientId="c1" />)
        expect(screen.getByText("Histórico de compras")).toBeTruthy()
        expect(screen.queryByText("Crédito do cliente")).toBeNull()
        expect(screen.queryByText("Frota")).toBeNull()

        mocks.can.mockReturnValue(true)
        mocks.status.mockReturnValue({ ...erpStatus, ativo: false })
        rerender(<ClientSourcePanels clientId="c1" />)
        expect(container.textContent).toBe("")
    })

    it("cliente que não veio da fonte explica por que não há dados, com o nome da fonte", () => {
        mocks.summary.mockReturnValue(ok({ vinculado: false, meses: 12, total: 0, notas: 0, ultimaCompra: null, maisComprados: [] }))
        mocks.credit.mockReturnValue(ok({ vinculado: false }))
        render(<ClientSourcePanels clientId="c2" />)
        expect(screen.getByText(/o histórico aparece para clientes sincronizados/)).toBeTruthy()
        expect(screen.getByText(/o crédito aparece para clientes sincronizados/)).toBeTruthy()
        expect(screen.getByText(/^Este cliente não veio do ERP \(cadastro ou planilha\): o histórico/)).toBeTruthy()
    })

    it("só os painéis que o conector oferece, com a legenda da fonte", () => {
        mocks.status.mockReturnValue({ ...erpStatus, fonte: "ERP X", legenda: "ERP X · dado de hoje", paineis: ["credito"] })
        render(<ClientSourcePanels clientId="c1" />)
        expect(screen.queryByText("Histórico de compras")).toBeNull()
        expect(screen.queryByText("Frota")).toBeNull()
        expect(screen.getByText("Crédito do cliente")).toBeTruthy()
        expect(screen.getByText("ERP X · dado de hoje")).toBeTruthy()
        expect(screen.getByText("Situação do crédito")).toBeTruthy()
    })

    it("segue a ordem e os desligados da empresa (status.paineis)", () => {
        mocks.status.mockReturnValue({ ...erpStatus, paineis: ["frota", "compras"] })
        render(<ClientSourcePanels clientId="c1" />)
        const titles = screen.getAllByRole("heading").map((heading) => heading.textContent)
        expect(titles.indexOf("Frota")).toBeLessThan(titles.indexOf("Histórico de compras"))
        expect(screen.queryByText("Crédito do cliente")).toBeNull()
    })
})
