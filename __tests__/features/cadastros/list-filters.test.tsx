/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { framerMotionMock } from "../../helpers/framer-motion"

vi.mock("framer-motion", () => framerMotionMock())

import { ListFilters, SEARCH_DEBOUNCE_MS } from "@/features/cadastros/components/ListFilters"
import { FilterGroup } from "@/features/cadastros/components/FilterGroup"

afterEach(() => {
    cleanup()
    vi.useRealTimers()
})

function renderFilters(overrides: Partial<React.ComponentProps<typeof ListFilters>> = {}) {
    const onSearch = vi.fn()
    const onClear = vi.fn()
    render(
        <ListFilters total={7} onClear={onClear} search={{ value: "", onChange: onSearch, placeholder: "Nome..." }} {...overrides}>
            <FilterGroup label="Status" className="flex-1 min-w-[150px]">
                <span>filtro da página</span>
            </FilterGroup>
        </ListFilters>,
    )
    return { onSearch, onClear }
}

describe("ListFilters (wrapper genérico de filtros)", () => {
    it("busca ocupa o espaço disponível e os filtros da página ficam na mesma linha", () => {
        renderFilters()
        expect(screen.getByLabelText("Busca").closest('[class*="flex-[2]"]')).toBeTruthy()
        expect(screen.getByText("filtro da página")).toBeTruthy()
        expect(screen.getByText("7 REGISTROS")).toBeTruthy()
    })

    it("as linhas sempre quebram: o filtro que não cabe desce, nada é cortado (GO-DEV-795)", () => {
        renderFilters({ secondary: <FilterGroup label="Pneus"><span>pneus</span></FilterGroup> })
        for (const row of [screen.getByLabelText("Busca").closest(".flex-wrap"), screen.getByText("pneus").closest(".flex-wrap")]) {
            expect(row).toBeTruthy()
            expect(row?.className).not.toMatch(/flex-nowrap/)
        }
        // No celular, um filtro por linha, sem a largura mínima do desktop.
        const group = screen.getByText("filtro da página").closest("div.flex-col")
        expect(group?.classList.contains("max-md:basis-full")).toBe(true)
        expect(group?.classList.contains("max-md:min-w-0")).toBe(true)
    })

    it("Ordenar e Exibir ficam numa linha própria, a última do cartão, e o Limpar não mexe neles", () => {
        const onSort = vi.fn()
        const onView = vi.fn()
        const { onClear } = renderFilters({
            secondary: <FilterGroup label="Pneus"><span>pneus</span></FilterGroup>,
            extra: <div>linha extra</div>,
            display: {
                sort: { value: "nome", options: [{ value: "nome", label: "Nome" }, { value: "atualizado", label: "Recentes" }], onChange: onSort },
                view: { value: "cards", options: [{ value: "cards", label: "Cards" }, { value: "lista", label: "Lista" }], onChange: onView },
            },
        })
        const display = screen.getByTestId("list-display-controls")
        expect(display.parentElement?.lastElementChild).toBe(display)
        expect(screen.getByText("linha extra").compareDocumentPosition(display) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(display.contains(screen.getByRole("radiogroup", { name: "Ordenar" }))).toBe(true)
        expect(display.contains(screen.getByRole("radiogroup", { name: "Exibir" }))).toBe(true)
        fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }))
        expect(onClear).toHaveBeenCalled()
        expect(onSort).not.toHaveBeenCalled()
        expect(onView).not.toHaveBeenCalled()
    })

    it("sem segunda linha, a linha de Ordenar/Exibir aparece mesmo assim", () => {
        renderFilters({ display: { view: { value: "cards", options: [{ value: "cards", label: "Cards" }, { value: "lista", label: "Lista" }], onChange: vi.fn() } } })
        expect(screen.getByTestId("list-display-controls")).toBeTruthy()
    })

    it("aplica a busca só depois da espera (debounce)", () => {
        vi.useFakeTimers()
        const { onSearch } = renderFilters()
        fireEvent.change(screen.getByLabelText("Busca"), { target: { value: "ana" } })
        act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 50))
        expect(onSearch).not.toHaveBeenCalled()
        act(() => vi.advanceTimersByTime(60))
        expect(onSearch).toHaveBeenCalledWith("ana")
    })

    it("Limpar zera a busca digitada e chama onClear", () => {
        const { onClear } = renderFilters()
        const input = screen.getByLabelText("Busca") as HTMLInputElement
        fireEvent.change(input, { target: { value: "x" } })
        fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }))
        expect(onClear).toHaveBeenCalled()
        expect(input.value).toBe("")
    })

    it("segunda linha (secondary) fica abaixo, no mesmo card, fora da linha do Limpar", () => {
        renderFilters({ secondary: <FilterGroup label="Ordenar"><span>ordenação</span></FilterGroup> })
        const secondRow = screen.getByText("ordenação").closest(".flex-wrap")
        expect(secondRow).toBeTruthy()
        expect(secondRow?.contains(screen.getByLabelText("Busca"))).toBe(false)
        expect(secondRow?.contains(screen.getByRole("button", { name: "Limpar filtros" }))).toBe(false)
    })

    it.each([
        [16031, "16.031 REGISTROS"],
        [1250000, "1.250.000 REGISTROS"],
        [1, "1 REGISTRO"],
        [2, "2 REGISTROS"],
    ])("contador com %i mostra \"%s\" (#64)", (total, text) => {
        renderFilters({ total })
        expect(screen.getByText(text)).toBeTruthy()
    })

    it("sem resultados, o contador não aparece (#64)", () => {
        renderFilters({ total: 0 })
        expect(screen.queryByText(/REGISTRO/)).toBeNull()
    })

    it("sem busca: mostra só os filtros da página e o Limpar", () => {
        renderFilters({ search: undefined })
        expect(screen.queryByLabelText("Busca")).toBeNull()
        expect(screen.getByRole("button", { name: "Limpar filtros" })).toBeTruthy()
    })
})
