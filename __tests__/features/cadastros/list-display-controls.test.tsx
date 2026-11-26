/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"

vi.mock("framer-motion", () => framerMotionMock())
// Select nativo no lugar do Radix (que não abre no happy-dom): mesmo rótulo e opções do Select do DS.
vi.mock("@/components/zaturno/select", () => ({
    Select: ({ label, value, onValueChange, options }: { label: string; value?: string; onValueChange: (value: string) => void; options: { value: string; label: string }[] }) => (
        <select aria-label={`${label} (celular)`} value={value ?? ""} onChange={(event) => onValueChange(event.target.value)}>
            {options.map((option) => (
                <option key={option.value} value={option.value}>
                    {option.label}
                </option>
            ))}
        </select>
    ),
}))

import { ListDisplayControls } from "@/features/cadastros/components/ListDisplayControls"

afterEach(cleanup)

const SORTS = [
    { value: "nome", label: "Nome" },
    { value: "preco_asc", label: "Menor preço" },
    { value: "preco_desc", label: "Maior preço" },
    { value: "atualizado", label: "Recentes" },
] as const
const VIEWS = [
    { value: "cards", label: "Cards" },
    { value: "lista", label: "Lista" },
] as const

describe("ListDisplayControls (Ordenar e Exibir)", () => {
    it("mostra todas as opções de Ordenar e Exibir no desktop e o seletor de Ordenar no celular", () => {
        const onSort = vi.fn()
        const onView = vi.fn()
        render(<ListDisplayControls sort={{ value: "nome", options: SORTS, onChange: onSort }} view={{ value: "cards", options: VIEWS, onChange: onView }} />)
        const sort = screen.getByRole("radiogroup", { name: "Ordenar" })
        expect(within(sort).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Nome", "Menor preço", "Maior preço", "Recentes"])
        // A exibição vale na raiz do seletor (o item do grupo), para nada sobrar no celular (ZC-57).
        expect(sort.parentElement!.classList.contains("md:flex")).toBe(true)
        expect(sort.parentElement!.classList.contains("hidden")).toBe(true)
        const view = screen.getByRole("radiogroup", { name: "Exibir" })
        expect(within(view).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Cards", "Lista"])

        const mobile = screen.getByLabelText("Ordenar por (celular)") as HTMLSelectElement
        expect(mobile.value).toBe("nome")
        expect(Array.from(mobile.options).map((option) => option.textContent)).toEqual(["Nome", "Menor preço", "Maior preço", "Recentes"])
        expect(screen.getByTestId("list-sort-select").classList.contains("md:hidden")).toBe(true)
        fireEvent.change(screen.getByLabelText("Ordenar por (celular)"), { target: { value: "atualizado" } })
        expect(onSort).toHaveBeenCalledWith("atualizado")
        fireEvent.click(within(view).getByRole("radio", { name: "Lista" }))
        expect(onView).toHaveBeenCalledWith("lista")
    })

    it("sem ordenação mostra só o Exibir; sem nenhum dos dois não renderiza a linha", () => {
        const { rerender } = render(<ListDisplayControls view={{ value: "cards", options: VIEWS, onChange: vi.fn() }} />)
        expect(screen.queryByRole("radiogroup", { name: "Ordenar" })).toBeNull()
        expect(screen.getByRole("radiogroup", { name: "Exibir" })).toBeTruthy()
        rerender(<ListDisplayControls />)
        expect(screen.queryByTestId("list-display-controls")).toBeNull()
    })
})
