/** @vitest-environment happy-dom */

import React from "react"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { PurchaseStatusSettingsDto } from "@/features/clients/types"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ settings: null as PurchaseStatusSettingsDto | null, mutateAsync: vi.fn() }))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/features/clients/hooks/usePurchaseStatusSettings", () => ({
    usePurchaseStatusSettings: () => ({ data: mocks.settings, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
    useUpdatePurchaseWindow: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))

import { PurchaseStatusCard } from "@/features/clients/components/settings/PurchaseStatusCard"
import { PurchaseStatusBadge } from "@/features/clients/components/PurchaseStatusBadge"

beforeEach(() => {
    vi.clearAllMocks()
    mocks.mutateAsync.mockResolvedValue(undefined)
    mocks.settings = {
        padrao: { ativoMeses: 6, inativoMeses: 12 },
        empresa: { ativoMeses: 6, inativoMeses: 12 },
        filiais: [
            { id: "f1", codigo: "CVEL", nome: "Cascavel", regra: { ativoMeses: 3, inativoMeses: 6 } },
            { id: "f2", codigo: "TOL", nome: "Toledo", regra: null },
        ],
    }
})

const thumb = (label: string) => screen.getAllByRole("slider", { name: label })[0]!
const press = (label: string, key: string, times = 1) => {
    for (let n = 0; n < times; n++) fireEvent.keyDown(thumb(label), { key })
}

describe("card Situação de compra", () => {
    it("régua da empresa; só as filiais com regra própria na lista; voltar a filial à da empresa", async () => {
        render(<PurchaseStatusCard canManage />)
        expect(thumb("Ativo até (meses)").getAttribute("aria-valuenow")).toBe("6")
        expect(thumb("Inativo depois de (meses)").getAttribute("aria-valuetext")).toBe("12 meses")
        expect(screen.getByText("ativo até 3 meses, inativo depois de 6 meses")).toBeTruthy()
        expect(screen.queryByText(/Toledo/)).toBeNull()
        expect(screen.getByText("A outra filial usa a regra da empresa.")).toBeTruthy()
        // Empresa no padrão: sem "Voltar ao padrão".
        expect(screen.queryByText(/Voltar ao padrão/)).toBeNull()

        fireEvent.click(screen.getByRole("button", { name: "Usar a da empresa" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ filialId: "f1", regra: null }))
    })

    it("ajusta os prazos pela régua (um ponto empurra o outro) e salva a regra da empresa", async () => {
        render(<PurchaseStatusCard canManage />)
        expect(screen.getByRole("button", { name: "Salvar" }).hasAttribute("disabled")).toBe(true)
        const values = () => [thumb("Ativo até (meses)"), thumb("Inativo depois de (meses)")].map((el) => el.getAttribute("aria-valuenow"))
        // Ativo passando do inativo empurra o inativo (sempre 1 mês depois), sem trocar de lugar.
        press("Ativo até (meses)", "ArrowRight", 10)
        expect(values()).toEqual(["16", "17"])
        // Inativo voltando até o ativo empurra o ativo; nos extremos, 1 e 2 / 47 e 48.
        press("Inativo depois de (meses)", "Home")
        expect(values()).toEqual(["1", "2"])
        press("Ativo até (meses)", "End")
        expect(values()).toEqual(["47", "48"])

        press("Ativo até (meses)", "Home")
        press("Ativo até (meses)", "ArrowRight", 2)
        press("Inativo depois de (meses)", "PageDown", 8)
        press("Inativo depois de (meses)", "ArrowRight", 1)
        expect(screen.getByText("de 3 a 9 meses")).toBeTruthy()
        await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).hasAttribute("disabled")).toBe(false))
        fireEvent.click(screen.getByRole("button", { name: "Salvar" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ filialId: null, regra: { ativoMeses: 3, inativoMeses: 9 } }))
    })

    it("edita a regra própria de uma filial no modal", async () => {
        render(<PurchaseStatusCard canManage />)
        fireEvent.click(screen.getByRole("button", { name: "Editar" }))
        const dialog = await screen.findByRole("dialog")
        const inativo = within(dialog).getByRole("slider", { name: "Inativo depois de (meses)" })
        expect(inativo.getAttribute("aria-valuenow")).toBe("6")
        expect(within(dialog).getByRole("switch", { name: 'Usar a faixa "Em risco"' }).getAttribute("aria-checked")).toBe("true")
        fireEvent.keyDown(inativo, { key: "ArrowRight" })
        fireEvent.click(await within(dialog).findByRole("button", { name: "Salvar" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ filialId: "f1", regra: { ativoMeses: 3, inativoMeses: 7 } }))
    })

    it("desliga a faixa Em risco (um ponto só, prazos iguais) e religa com o inativo 6 meses depois", async () => {
        render(<PurchaseStatusCard canManage />)
        // Switch do DS (Radix): o estado fica em aria-checked.
        const toggle = screen.getByRole("switch", { name: 'Usar a faixa "Em risco"' })
        expect(toggle.getAttribute("aria-checked")).toBe("true")
        fireEvent.click(toggle)
        expect(screen.queryByText("Em risco")).toBeNull()
        expect(screen.queryByRole("slider", { name: "Inativo depois de (meses)" })).toBeNull()
        expect(screen.getByText("mais de 6 meses")).toBeTruthy()
        fireEvent.click(await screen.findByRole("button", { name: "Salvar" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ filialId: null, regra: { ativoMeses: 6, inativoMeses: 6 } }))

        fireEvent.click(toggle)
        expect(thumb("Inativo depois de (meses)").getAttribute("aria-valuenow")).toBe("12")
    })

    it("filial sem a faixa Em risco aparece como corte só na lista", () => {
        mocks.settings!.filiais[0]!.regra = { ativoMeses: 3, inativoMeses: 3 }
        render(<PurchaseStatusCard canManage />)
        expect(screen.getByText("ativo até 3 meses, inativo depois disso")).toBeTruthy()
    })

    it("sem settings.clientprofile.manage: só leitura", () => {
        render(<PurchaseStatusCard canManage={false} />)
        expect(thumb("Ativo até (meses)").getAttribute("aria-disabled")).toBe("true")
        expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
        expect(screen.queryByRole("button", { name: /Regra para uma filial/ })).toBeNull()
        expect(screen.queryByRole("button", { name: "Usar a da empresa" })).toBeNull()
    })
})

describe("selo da situação de compra na ficha", () => {
    it("explica a última compra e a regra que valeu (da filial)", () => {
        const fourMonthsAgo = new Date()
        fourMonthsAgo.setMonth(fourMonthsAgo.getMonth() - 4)
        render(<PurchaseStatusBadge situacao={{ status: "em_risco", ativoMeses: 3, inativoMeses: 6, filial: "Cascavel" }} ultimaCompraEm={fourMonthsAgo.toISOString()} />)
        const badge = screen.getByText("Em risco").closest("[title]")!
        expect(badge.getAttribute("title")).toBe("Em risco: última compra há 4 meses · regra da filial Cascavel: ativo até 3 meses, inativo depois de 6 meses.")
    })
})
