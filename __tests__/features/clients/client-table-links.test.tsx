/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"

vi.mock("framer-motion", () => framerMotionMock())

import { ClientTable } from "@/features/clients/components/ClientTable"
import type { ClientListItemDto } from "@/features/clients/types"
import type { CustomFieldDto } from "@/features/custom-fields/types"

const client = (campos: ClientListItemDto["campos"]): ClientListItemDto => ({
    id: "c1",
    documento: "11222333000181",
    razaoSocial: "Transportes Lima",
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
    ultimaCompraEm: null,
    situacaoCompra: { status: "sem_compra", ativoMeses: 6, inativoMeses: 12, filial: null },
    externo: null,
    tags: [],
    campos,
    importancia: { nivel: "sem_compra", faturamento12m: 0 },
})

const COLUMNS = [
    { chave: "website", rotulo: "Website", tipo: "texto" },
    { chave: "frota", rotulo: "Frota", tipo: "numero" },
    { chave: "obs", rotulo: "Observação", tipo: "texto" },
] as CustomFieldDto[]

function renderTable(campos: ClientListItemDto["campos"]) {
    const onOpen = vi.fn()
    render(<ClientTable items={[client(campos)]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpen={onOpen} fieldColumns={COLUMNS} />)
    return onOpen
}

afterEach(cleanup)

describe("lista de clientes: coluna de campo Texto com site (ZC-68)", () => {
    it("o valor vira link em nova guia, fora do botão que abre a ficha", () => {
        renderTable({ website: "zaturno.com.br", frota: 1250, obs: "Cliente antigo" })
        const link = screen.getByRole("link", { name: /zaturno\.com\.br/ })
        expect(link.getAttribute("href")).toBe("https://zaturno.com.br")
        expect(link.getAttribute("target")).toBe("_blank")
        expect(link.getAttribute("rel")).toContain("noopener")
        expect(link.closest("button")).toBeNull()
        expect(link.classList.contains("pointer-events-auto")).toBe(true)
        expect(link.classList.contains("z-10")).toBe(true)
        expect(screen.getAllByRole("link")).toHaveLength(1)
        expect(screen.getByText("1.250")).toBeTruthy()
        expect(screen.getByText("Cliente antigo")).toBeTruthy()
    })

    it("clicar no link não abre a ficha; clicar na linha (botão) abre uma vez", () => {
        const onOpen = renderTable({ website: "https://zaturno.com.br" })
        fireEvent.click(screen.getByRole("link", { name: /zaturno\.com\.br/ }))
        expect(onOpen).not.toHaveBeenCalled()
        const open = screen.getByRole("button", { name: "Abrir ficha de Transportes Lima" })
        expect(open.hasAttribute("disabled")).toBe(false)
        fireEvent.click(open)
        expect(onOpen).toHaveBeenCalledTimes(1)
    })

    it("as dicas (title) continuam alcançáveis pelo mouse e clicar nelas abre a ficha uma vez", () => {
        const onOpen = vi.fn()
        const item = { ...client({ website: "zaturno.com.br" }), contatoPrincipal: { nome: "Ana", celular: "5545933221100", whatsappValido: false }, ultimaCompraEm: "2024-01-10T00:00:00.000Z" }
        render(<ClientTable items={[item]} hasMore={false} isFetchingMore={false} onLoadMore={vi.fn()} onOpen={onOpen} fieldColumns={COLUMNS} showPurchases />)
        const content = screen.getByRole("button", { name: "Abrir ficha de Transportes Lima" }).nextElementSibling as HTMLElement
        expect(content.className).toContain("[&_[title]]:pointer-events-auto")
        const phone = screen.getByText("+55 (45) 3322-1100").closest("[title]") as HTMLElement
        expect(phone.getAttribute("title")).toBe("Telefone fixo: não recebe campanha por WhatsApp")
        fireEvent.click(phone)
        expect(onOpen).toHaveBeenCalledTimes(1)
        const purchase = within(content).getByText("10/01/2024").closest("[title]") as HTMLElement
        expect(purchase.getAttribute("title")).toBeTruthy()
        fireEvent.click(purchase)
        expect(onOpen).toHaveBeenCalledTimes(2)
        // O link continua sem abrir a ficha.
        fireEvent.click(screen.getByRole("link", { name: /zaturno\.com\.br/ }))
        expect(onOpen).toHaveBeenCalledTimes(2)
    })

    it("o conteúdo da linha não captura o clique; campo vazio mostra \"—\" sem link", () => {
        renderTable({})
        const button = screen.getByRole("button", { name: "Abrir ficha de Transportes Lima" })
        const content = button.nextElementSibling as HTMLElement
        expect(content.classList.contains("pointer-events-none")).toBe(true)
        expect(within(content).getAllByText("—").length).toBeGreaterThanOrEqual(3)
        expect(screen.queryByRole("link")).toBeNull()
    })
})
