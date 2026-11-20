/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DEFAULT_PURCHASE_PROFILE } from "@/features/clients/constants"
import type { PurchaseProfileSettingsDto } from "@/features/clients/types"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ settings: null as PurchaseProfileSettingsDto | null, mutateAsync: vi.fn() }))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/features/clients/hooks/usePurchaseProfileSettings", () => ({
    usePurchaseProfileSettings: () => ({ data: mocks.settings, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
    useUpdatePurchaseProfile: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }),
}))

import { PurchaseProfileCard } from "@/features/clients/components/settings/PurchaseProfileCard"
import { PurchaseTags } from "@/features/clients/components/PurchaseTags"
import { ClientFilters, DEFAULT_CLIENT_FILTERS } from "@/features/clients/components/ClientFilters"

beforeEach(() => {
    vi.clearAllMocks()
    mocks.mutateAsync.mockResolvedValue(undefined)
    mocks.settings = { padrao: DEFAULT_PURCHASE_PROFILE, empresa: DEFAULT_PURCHASE_PROFILE }
})
afterEach(() => cleanup())

describe("tags de perfil de compra", () => {
    it("selos com a explicação na dica; com max, as primeiras e +N", () => {
        render(<PurchaseTags tags={["compra_frequente", "novo_cliente"]} max={1} />)
        expect(screen.getByText("Compra frequente").getAttribute("title")).toMatch(/está no ritmo/)
        expect(screen.queryByText("Novo cliente")).toBeNull()
        expect(screen.getByText("+1").getAttribute("title")).toBe("Novo cliente")
    })
})

describe('card "Perfil de compra"', () => {
    it("desliga uma tag, muda os limites e salva a configuração da empresa", async () => {
        render(<PurchaseProfileCard canManage />)
        expect((screen.getByLabelText("Compra frequente: até quantos dias") as HTMLInputElement).value).toBe("30")
        fireEvent.click(screen.getByRole("switch", { name: 'Usar a tag "Esfriando"' }))
        expect(screen.getByText("45 dias")).toBeTruthy() // 30 + 50% no texto de Compra frequente
        fireEvent.change(screen.getByLabelText("Novo cliente: até quantos dias"), { target: { value: "60" } })
        expect(await screen.findByText("60 dias")).toBeTruthy()
        const save = screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement
        await waitFor(() => expect(save.disabled).toBe(false))
        fireEvent.click(save)
        await waitFor(() =>
            expect(mocks.mutateAsync).toHaveBeenCalledWith({ compraFrequente: { ativo: true, dias: 30 }, esfriando: { ativo: false }, novoCliente: { ativo: true, dias: 60 }, toleranciaPct: 50 }),
        )
    })

    it("limite fora da faixa mostra o erro e não salva; sem a permissão, só leitura", async () => {
        render(<PurchaseProfileCard canManage />)
        fireEvent.change(screen.getByLabelText("Tolerância do ritmo (%)"), { target: { value: "5" } })
        expect(await screen.findByText("Mínimo de 10 %")).toBeTruthy()
        expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true)
        cleanup()
        render(<PurchaseProfileCard canManage={false} />)
        expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
        expect(screen.getByRole("switch", { name: 'Usar a tag "Novo cliente"' }).hasAttribute("disabled")).toBe(true)
    })
})

describe('filtro "Perfil de compra" da lista', () => {
    const filters = (tagsAtivas?: ("compra_frequente" | "esfriando" | "novo_cliente")[]) =>
        render(<ClientFilters values={DEFAULT_CLIENT_FILTERS} onChange={vi.fn()} onClear={vi.fn()} total={3} branches={[]} members={[]} showPurchases purchasesSource="ERP" tagsAtivas={tagsAtivas} />)

    it("só com tags ligadas; as opções são as ligadas pela empresa", () => {
        filters([])
        expect(screen.queryByText("Perfil de compra")).toBeNull()
        cleanup()
        filters(["compra_frequente", "novo_cliente"])
        expect(screen.getByText("Perfil de compra")).toBeTruthy()
        fireEvent.click(screen.getAllByRole("button", { name: /Todos/ }).at(-1)!)
        expect(screen.getByText("Compra frequente")).toBeTruthy()
        expect(screen.queryByText("Esfriando")).toBeNull()
    })
})
