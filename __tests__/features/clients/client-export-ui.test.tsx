/** @vitest-environment happy-dom */

import React from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import { format, subMonths } from "date-fns"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { framerMotionMock } from "../../helpers/framer-motion"

vi.mock("framer-motion", () => framerMotionMock())

import { ClientSelectionBar } from "@/features/clients/components/ClientSelectionBar"
import { LastPurchasePeriodFilter } from "@/features/clients/components/LastPurchasePeriodFilter"
import { exportFiltersBody } from "@/features/clients/hooks/useClientListExport"
import type { LeadSelectionState } from "@/features/funnel/hooks/useLeadSelection"

const selectionOf = (over: Partial<LeadSelectionState> = {}) =>
    ({
        ids: new Set(["a", "b"]),
        allFilter: false,
        count: () => 2,
        stateOf: () => true,
        selectAllFilter: vi.fn(),
        clear: vi.fn(),
        ...over,
    }) as unknown as LeadSelectionState

beforeEach(() => vi.clearAllMocks())

describe("exportar clientes (GO-DEV-873)", () => {
    it("filtros da tela viram o corpo da exportação sem os vazios", () => {
        expect(exportFiltersBody({ busca: " ", filial: [], vendedor: ["v1"], compras: [], compraDe: "", compraAte: "2025-03-31" })).toEqual({ vendedor: ["v1"], compraAte: "2025-03-31" })
    })

    it("barra da seleção: exporta os marcados nos dois formatos e oferece todos os do filtro", () => {
        const onExport = vi.fn()
        const selection = selectionOf()
        render(<ClientSelectionBar selection={selection} total={120} loadedIds={["a", "b"]} pending={false} onExport={onExport} />)
        expect(screen.getByText(/clientes selecionados/)).toBeTruthy()
        fireEvent.click(screen.getByRole("button", { name: /Planilha completa/ }))
        fireEvent.click(screen.getByRole("button", { name: /Lista para campanha/ }))
        expect(onExport.mock.calls).toEqual([["completa"], ["campanha"]])
        fireEvent.click(screen.getByRole("button", { name: "Selecionar todos os 120 do filtro" }))
        expect(selection.selectAllFilter).toHaveBeenCalled()
    })

    it("lista para campanha fica desabilitada acima de 5.000 clientes", () => {
        render(<ClientSelectionBar selection={selectionOf({ allFilter: true, count: () => 5001 })} total={5001} loadedIds={["a"]} pending={false} onExport={vi.fn()} />)
        expect(screen.getByRole("button", { name: /Lista para campanha/ }).hasAttribute("disabled")).toBe(true)
        expect(screen.getByRole("button", { name: /Planilha completa/ }).hasAttribute("disabled")).toBe(false)
        expect(screen.getByText("Todos os clientes do filtro")).toBeTruthy()
    })

    it("período da última compra: atalho de inatividade preenche só o fim do período", () => {
        const onChange = vi.fn()
        render(<LastPurchasePeriodFilter startDate="" endDate="" onChange={onChange} />)
        fireEvent.click(screen.getByRole("button", { name: /Qualquer data/ }))
        fireEvent.click(screen.getByRole("button", { name: /Há mais de 12 meses/ }))
        expect(onChange).toHaveBeenCalledWith({ compraDe: "", compraAte: format(subMonths(new Date(), 12), "yyyy-MM-dd") })
    })
})
