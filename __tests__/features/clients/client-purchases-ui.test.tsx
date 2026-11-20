/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { ClientListItemDto } from "@/features/clients/types"
import type { PurchaseStatus } from "@/features/clients/constants"

vi.mock("framer-motion", () => {
    const passthrough = (tag: string) =>
        function Motion({ children, initial: _i, animate: _a, transition: _t, exit: _e, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            return React.createElement(tag, props, children)
        }
    return {
        motion: new Proxy({}, { get: (_target, tag: string) => passthrough(tag) }),
        AnimatePresence: ({ children }: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, children),
        useReducedMotion: () => true,
    }
})

import { ClientFilters, DEFAULT_CLIENT_FILTERS } from "@/features/clients/components/ClientFilters"
import { ClientTable } from "@/features/clients/components/ClientTable"

const client = (id: string, ultimaCompraEm: string | null, status: PurchaseStatus = ultimaCompraEm ? "ativo" : "sem_compra"): ClientListItemDto => ({
    id,
    documento: "11222333000181",
    razaoSocial: `Cliente ${id}`,
    nomeFantasia: null,
    cidade: "Cascavel",
    uf: "PR",
    tipoPessoa: "pj",
    filialId: null,
    filialNome: null,
    vendedorId: null,
    vendedorNome: null,
    optOut: null,
    contatoPrincipal: null,
    ultimaCompraEm,
    situacaoCompra: { status, ativoMeses: 6, inativoMeses: 12, filial: null },
    externo: null,
    tags: [],
    campos: {},
    importancia: { nivel: "sem_compra", faturamento12m: 0 },
})

const table = (showPurchases: boolean) =>
    render(<ClientTable items={[client("a", new Date().toISOString()), client("b", "2024-01-10T00:00:00.000Z", "inativo"), client("c", null), client("d", "2026-01-10T00:00:00.000Z", "em_risco")]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpen={vi.fn()} showPurchases={showPurchases} purchasesSource={showPurchases ? "ERP" : undefined} />)

const filters = (showPurchases: boolean, riskBand?: boolean) =>
    render(<ClientFilters values={DEFAULT_CLIENT_FILTERS} onChange={vi.fn()} onClear={vi.fn()} total={3} branches={[]} members={[]} showPurchases={showPurchases} purchasesSource={showPurchases ? "ERP" : undefined} riskBand={riskBand} />)

describe("telefone do contato principal na lista", () => {
    it("fixo aparece como fixo (sem o 9 inserido no celular) e explica que não recebe campanha", () => {
        const withPhone = (id: string, celular: string, whatsappValido: boolean) => ({ ...client(id, null), contatoPrincipal: { nome: `Contato ${id}`, celular, whatsappValido } })
        render(<ClientTable items={[withPhone("f", "5545933221100", false), withPhone("w", "5545999887766", true)]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpen={vi.fn()} />)
        const fixo = screen.getByText("+55 (45) 3322-1100").closest("[title]")
        expect(fixo?.getAttribute("title")).toBe("Telefone fixo: não recebe campanha por WhatsApp")
        expect(screen.getByText("fixo")).toBeTruthy()
        expect(screen.getByText("+55 (45) 99988-7766").closest("[title]")).toBeNull()
    })
})

describe("compras do cliente na lista", () => {
    it("com ERP: coluna Última compra com a situação (Ativo, Em risco, Inativo) e Sem registro, e filtro Situação de compra", () => {
        table(true)
        expect(screen.getByText("Última compra")).toBeTruthy()
        expect(screen.getByText("Ativo")).toBeTruthy()
        expect(screen.getByText("Inativo")).toBeTruthy()
        expect(screen.getByText("Sem registro")).toBeTruthy()
        // A dica explica a regra que valeu.
        expect(screen.getByText("Em risco").closest("[title]")?.getAttribute("title")).toMatch(/^Em risco: última compra há .+ · regra da empresa: ativo até 6 meses, inativo depois de 12 meses\.$/)

        filters(true)
        expect(screen.getByText("Situação de compra (ERP)")).toBeTruthy()
    })

    it("regra própria da filial: ícone de filial ao lado da situação (a da empresa fica sem)", () => {
        const daFilial = { ...client("f", new Date().toISOString(), "em_risco"), situacaoCompra: { status: "em_risco" as const, ativoMeses: 3, inativoMeses: 3, filial: "Cascavel" } }
        render(<ClientTable items={[daFilial, client("e", new Date().toISOString())]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpen={vi.fn()} showPurchases purchasesSource="ERP" />)
        expect(screen.getAllByLabelText(/^Regra da filial/).map((icon) => icon.getAttribute("aria-label"))).toEqual(["Regra da filial Cascavel"])
    })

    it("filtro Situação de compra: sem a faixa Em risco em nenhuma regra, a opção some", () => {
        // O último "Todas" é o filtro Importância (issue #87); o da situação vem antes.
        const open = () => fireEvent.click(screen.getAllByRole("button", { name: /Todas/ }).at(-2)!)
        filters(true)
        open()
        expect(screen.getByText("Em risco")).toBeTruthy()
        cleanup()
        filters(true, false)
        open()
        expect(screen.getByText("Sem compra registrada")).toBeTruthy()
        expect(screen.queryByText("Em risco")).toBeNull()
    })

    it("sem ERP: nem coluna nem filtro de compras", () => {
        table(false)
        expect(screen.queryByText("Última compra")).toBeNull()
        expect(screen.queryByText("Sem registro")).toBeNull()

        filters(false)
        expect(screen.queryByText("Situação de compra (ERP)")).toBeNull()
    })
})
