/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { CustomFieldFilterGroups, customFieldFilterGroupClass } from "@/features/custom-fields/components/filters/CustomFieldFilterGroups"

afterEach(cleanup)

const field = (chave: string, rotulo: string, tipo: string, opcoes: string[] = []) => ({ id: chave, chave, rotulo, tipo, opcoes }) as unknown as CustomFieldDto

describe("CustomFieldFilterGroups (GO-DEV-795)", () => {
    it("largura mínima pelo tipo: Todos | Preenchido | Vazio não fica espremido nem quebra o texto", () => {
        expect(customFieldFilterGroupClass(field("a", "A", "texto"))).toContain("min-w-[240px]")
        expect(customFieldFilterGroupClass(field("a", "A", "texto"))).toContain("whitespace-nowrap")
        expect(customFieldFilterGroupClass(field("a", "A", "sim_nao"))).toContain("min-w-[240px]")
        expect(customFieldFilterGroupClass(field("a", "A", "lista", ["x"]))).toContain("min-w-[180px]")
        expect(customFieldFilterGroupClass(field("a", "A", "data"))).toContain("min-w-[200px]")
        expect(customFieldFilterGroupClass(field("a", "A", "numero"))).toContain("min-w-[220px]")
    })

    it("um grupo por campo, e a escolha grava o filtro codificado", () => {
        const onChange = vi.fn()
        render(<CustomFieldFilterGroups fields={[field("pneus", "Pneus", "texto")]} value={[]} onChange={onChange} />)
        const group = screen.getByRole("radiogroup", { name: "Pneus" })
        expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Todos", "Preenchido", "Vazio"])
        fireEvent.click(within(group).getByRole("radio", { name: "Vazio" }))
        expect(onChange).toHaveBeenCalledWith([expect.stringContaining("pneus")])
    })
})
