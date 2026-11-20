/** @vitest-environment happy-dom */

import React from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("framer-motion", () => {
    const passthrough = (tag: string) =>
        function Motion({ children, initial: _i, animate: _a, transition: _t, exit: _e, variants: _v, layout: _l, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            return React.createElement(tag, props, children)
        }
    return {
        motion: new Proxy({}, { get: (_target, tag: string) => passthrough(tag) }),
        AnimatePresence: ({ children }: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, children),
        useReducedMotion: () => true,
        animate: () => ({ stop: vi.fn() }),
        useMotionValue: (value: number) => ({ get: () => value, set: vi.fn(), on: () => vi.fn() }),
        useTransform: (_value: unknown, fn: (v: number) => string) => fn(0),
    }
})

const mocks = vi.hoisted(() => ({
    can: vi.fn(() => true),
    mutate: vi.fn(),
    data: { corteAlta: 80, corteMedia: 95, atrasadasPrimeiro: true, distribuicao: { alta: 12, media: 30, baixa: 58, sem_compra: 7 } },
}))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/client-importance/hooks/useImportanceSettings", () => ({
    useImportanceSettings: () => ({ data: mocks.data, isLoading: false, isError: false, refetch: vi.fn() }),
    useSaveImportanceSettings: () => ({ mutate: mocks.mutate, isPending: false }),
}))
vi.mock("@/components/motion/AnimatedNumber", () => ({ AnimatedNumber: ({ value }: { value: number }) => React.createElement("span", null, String(value)) }))

import { ImportanceBadge } from "@/features/client-importance/components/ImportanceBadge"
import { ClientImportanceFacts } from "@/features/client-importance/components/ClientImportanceFacts"
import { ImportanceSettingsCard } from "@/features/client-importance/components/settings/ImportanceSettingsCard"

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(true)
})
afterEach(cleanup)

describe("selo e faturamento (issue #87)", () => {
    it("selo da importância com o texto de ajuda", () => {
        render(<ImportanceBadge importancia={{ nivel: "alta", faturamento12m: 1500 }} />)
        const badge = screen.getByText("Importância alta").closest("[title]")
        expect(badge?.getAttribute("title")?.replace(/\s/g, " ")).toBe("Calculada pelo faturamento dos últimos 12 meses. R$ 1.500,00 em 12 meses.")
    })

    it("ficha: abaixo da última compra, o faturamento ou \"Sem faturamento em 12 meses\" (critério 2)", () => {
        const { rerender } = render(<ClientImportanceFacts importancia={{ nivel: "media", faturamento12m: 2500.5 }} ultimaCompraEm={null} />)
        expect(screen.getByText(/^R\$\s2\.500,50 em 12 meses$/)).toBeTruthy()
        rerender(<ClientImportanceFacts importancia={{ nivel: "sem_compra", faturamento12m: 0 }} ultimaCompraEm={null} />)
        expect(screen.getByText("Sem faturamento em 12 meses")).toBeTruthy()
        expect(screen.getByText("Sem compra em 12 meses")).toBeTruthy()
    })
})

describe("Configurações › Carteira › Importância", () => {
    it("mostra os cortes, a distribuição e recusa Média menor que Alta", async () => {
        render(<ImportanceSettingsCard />)
        expect((screen.getByLabelText("Corte de Alta (%)") as HTMLInputElement).value).toBe("80")
        expect(screen.getByText("58")).toBeTruthy()
        fireEvent.change(screen.getByLabelText("Corte de Média (%)"), { target: { value: "70" } })
        await waitFor(() => expect(screen.getByText("O corte de Média deve ser maior que o de Alta")).toBeTruthy())
        fireEvent.click(screen.getByRole("button", { name: "Salvar" }))
        await waitFor(() => expect(mocks.mutate).not.toHaveBeenCalled())
    })

    it("salva os cortes novos", async () => {
        render(<ImportanceSettingsCard />)
        fireEvent.change(screen.getByLabelText("Corte de Alta (%)"), { target: { value: "70" } })
        await waitFor(() => expect((screen.getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(false))
        fireEvent.submit(screen.getByRole("button", { name: "Salvar" }).closest("form")!)
        await waitFor(() => expect(mocks.mutate).toHaveBeenCalledWith({ corteAlta: 70, corteMedia: 95, atrasadasPrimeiro: true }))
    })

    it("sem a permissão: somente leitura (campos desabilitados, sem Salvar)", () => {
        mocks.can.mockReturnValue(false)
        render(<ImportanceSettingsCard />)
        expect((screen.getByLabelText("Corte de Alta (%)") as HTMLInputElement).disabled).toBe(true)
        expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
    })
})
