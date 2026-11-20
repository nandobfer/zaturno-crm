/** @vitest-environment happy-dom */

import React from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { CadastroHeader } from "@/features/cadastros/components/CadastroHeader"

afterEach(cleanup)

/** Linha do título (`PageHeader`, #188): título, selo e ações. */
const titleRow = () => screen.getByRole("heading", { level: 1 }).closest("[data-page-header-row]") as HTMLElement

describe("CadastroHeader", () => {
    it("coloca as ações na mesma linha do título e a descrição na linha de baixo", () => {
        render(
            <CadastroHeader title="Ofertas" description="Promoções da empresa">
                <button type="button">Importar</button>
                <button type="button">Nova oferta</button>
            </CadastroHeader>,
        )
        const row = titleRow()
        expect(row.contains(screen.getByRole("button", { name: "Importar" }))).toBe(true)
        expect(row.contains(screen.getByRole("button", { name: "Nova oferta" }))).toBe(true)

        const description = screen.getByText("Promoções da empresa")
        expect(row.contains(description)).toBe(false)
        expect(row.nextElementSibling).toBe(description)
    })

    it("exibe o botão de actionLabel na linha do título e chama onAction", () => {
        const onAction = vi.fn()
        render(<CadastroHeader title="Usuários" description="Equipe" actionLabel="Convidar usuário" onAction={onAction} />)
        const button = screen.getByRole("button", { name: "Convidar usuário" })
        expect(titleRow().contains(button)).toBe(true)
        fireEvent.click(button)
        expect(onAction).toHaveBeenCalledTimes(1)
    })

    it("não renderiza o grupo de ações quando não há ação (ex.: sem permissão)", () => {
        const { container } = render(
            <CadastroHeader title="Trilha de auditoria" description="Ações registradas">
                {false}
                {null}
            </CadastroHeader>,
        )
        expect(container.querySelector("[data-header-actions]")).toBeNull()
        expect(screen.getByText("Ações registradas")).toBeTruthy()
    })
})
