/** @vitest-environment happy-dom */

import React from "react"
import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SourceStatusDto } from "@/features/data-sources/panels/types"

const mocks = vi.hoisted(() => ({ status: vi.fn() }))
vi.mock("@/features/clients/hooks/useSourceStatus", () => ({ useSourceStatus: () => ({ data: mocks.status() }) }))
vi.mock("framer-motion", () => {
    const passthrough = (tag: string) =>
        function Motion({ children, initial: _i, animate: _a, exit: _e, transition: _t, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            return React.createElement(tag, props, children)
        }
    return { AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>, motion: new Proxy({}, { get: (_t, tag: string) => passthrough(tag) }) }
})

import { SourceStatusNotice } from "@/features/clients/components/source-panels/SourceStatusNotice"

const status = (overrides: Partial<SourceStatusDto>): SourceStatusDto => ({
    ativo: true,
    estado: "ok",
    mensagem: null,
    verificadoEm: null,
    sincronizadoEm: "2026-09-30T08:00:00.000Z",
    falha: null,
    fonte: "ERP",
    legenda: "ERP · dado de ontem",
    paineis: ["compras", "credito", "frota"],
    ...overrides,
})

beforeEach(() => vi.clearAllMocks())

describe("aviso da situação da fonte dos clientes", () => {
    it("tudo certo ou empresa sem fonte com painéis: não mostra nada", () => {
        mocks.status.mockReturnValue(status({}))
        const { container, rerender } = render(<SourceStatusNotice />)
        expect(container.textContent).toBe("")

        mocks.status.mockReturnValue(status({ ativo: false, estado: "fora", mensagem: "fora" }))
        rerender(<SourceStatusNotice />)
        expect(container.textContent).toBe("")
    })

    it("mostra a situação e a sincronização que falhou, com a data dos dados", () => {
        mocks.status.mockReturnValue(status({ estado: "restrito", mensagem: "O ERP está em atualização noturna.", falha: { em: "2026-10-01T08:00:00.000Z", erro: "O ERP está ocupado agora." } }))
        render(<SourceStatusNotice />)
        const notices = screen.getAllByRole("status").map((el) => el.textContent)
        expect(notices[0]).toBe("O ERP está em atualização noturna.")
        expect(notices[1]).toMatch(/^A sincronização de 01\/10 às \d{2}:00 falhou: O ERP está ocupado agora\. Os clientes do ERP são de 30\/09/)
    })
})
