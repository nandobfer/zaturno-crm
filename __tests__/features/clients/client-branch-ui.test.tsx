/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ClientDetailDto } from "@/features/clients/types"
import { framerMotionMock } from "../../helpers/framer-motion"

const mocks = vi.hoisted(() => ({ can: vi.fn(), mutateAsync: vi.fn() }))

vi.mock("framer-motion", () => framerMotionMock())
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/companies/hooks/useCompanyDirectory", () => ({
    useCompanyHasBranches: () => ({ data: true }),
    useCompanyBranches: () => ({
        isLoading: false,
        data: [
            { id: "111111111111111111111111", codigo: "CVEL", nome: "Cascavel", uf: "PR" },
            { id: "222222222222222222222222", codigo: "TOL", nome: "Toledo", uf: "PR" },
        ],
    }),
}))
vi.mock("@/features/clients/hooks/useClientMutations", () => ({ useChangeClientBranch: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }) }))
// Select nativo no lugar do Radix (que não abre no jsdom).
vi.mock("@/components/zaturno/select", () => ({
    Select: ({ label, value, onValueChange, options }: { label: string; value?: string; onValueChange: (value: string) => void; options: { value: string; label: string }[] }) => (
        <select aria-label={label} value={value ?? ""} onChange={(event) => onValueChange(event.target.value)}>
            <option value="" />
            {options.map((option) => (
                <option key={option.value} value={option.value}>
                    {option.label}
                </option>
            ))}
        </select>
    ),
}))

import { ClientBranchButton, ClientBranchField } from "@/features/clients/components/ClientBranchField"

const client = { id: "c1", filialId: "111111111111111111111111", filialNome: "Cascavel", externo: null, filialAlteracao: null } as unknown as ClientDetailDto

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(true)
    mocks.mutateAsync.mockResolvedValue({})
})
afterEach(() => cleanup())

describe("filial na ficha do cliente", () => {
    it("mostra a última troca (quem, quando e o motivo)", () => {
        render(<ClientBranchField client={{ ...client, filialAlteracao: { em: "2026-10-05T15:00:00.000Z", por: "Ana", motivo: "Atendido em Cascavel" } }} />)
        expect(screen.getByText("Cascavel")).toBeTruthy()
        expect(screen.getByText(/Alterada por Ana em 05\/10\/2026: “Atendido em Cascavel”/)).toBeTruthy()
    })

    it("Trocar filial: outra filial e o motivo (mínimo de 10 caracteres) e manda para a API", async () => {
        render(<ClientBranchButton client={client} />)
        fireEvent.click(screen.getByRole("button", { name: "Trocar filial" }))
        const dialog = await screen.findByRole("dialog")
        const select = within(dialog).getByLabelText("Nova filial") as HTMLSelectElement
        // A filial atual não é opção.
        expect([...select.options].map((option) => option.textContent)).toEqual(["", "TOL · Toledo (PR)"])
        fireEvent.change(select, { target: { value: "222222222222222222222222" } })
        fireEvent.change(within(dialog).getByLabelText("Motivo da alteração"), { target: { value: "curto" } })
        await waitFor(() => expect(within(dialog).getByText(/pelo menos 10 caracteres/)).toBeTruthy())
        expect(within(dialog).getByRole("button", { name: "Alterar filial" }).hasAttribute("disabled")).toBe(true)

        fireEvent.change(within(dialog).getByLabelText("Motivo da alteração"), { target: { value: "Passou a comprar em Toledo" } })
        await waitFor(() => expect(within(dialog).getByRole("button", { name: "Alterar filial" }).hasAttribute("disabled")).toBe(false))
        fireEvent.click(within(dialog).getByRole("button", { name: "Alterar filial" }))
        await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledWith({ filialId: "222222222222222222222222", motivo: "Passou a comprar em Toledo" }))
    })

    it("sem clients.branch.edit: só a filial, sem Trocar filial", () => {
        mocks.can.mockReturnValue(false)
        render(
            <>
                <ClientBranchField client={client} />
                <ClientBranchButton client={client} />
            </>,
        )
        expect(screen.getByText("Cascavel")).toBeTruthy()
        expect(screen.queryByRole("button", { name: "Trocar filial" })).toBeNull()
    })
})
