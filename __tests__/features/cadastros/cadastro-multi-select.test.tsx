/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"


import { CadastroMultiSelect } from "@/features/cadastros/components/CadastroMultiSelect"

afterEach(cleanup)

describe("CadastroMultiSelect — busca interna (#74)", () => {
    it("ignora acento e maiúsculas", () => {
        render(
            <CadastroMultiSelect
                searchable
                options={[{ value: "sp", label: "São Paulo" }, { value: "rj", label: "Rio de Janeiro" }]}
                selected={[]}
                onSelect={() => undefined}
            />,
        )
        fireEvent.click(screen.getByRole("button", { name: /Selecionar/ }))
        fireEvent.change(screen.getByPlaceholderText("Buscar..."), { target: { value: "SAO" } })
        expect(screen.getByText("São Paulo")).toBeTruthy()
        expect(screen.queryByText("Rio de Janeiro")).toBeNull()
    })
})
