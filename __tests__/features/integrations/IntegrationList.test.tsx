/** @vitest-environment happy-dom */

import React from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { IntegrationListItemDto } from "@/features/integrations/types"

const mocks = vi.hoisted(() => ({ push: vi.fn(), useIntegrations: vi.fn(), testDialog: vi.fn(), debugDialog: vi.fn(), can: vi.fn() }))

vi.mock("@/features/integrations/hooks/useIntegrationStatusLive", () => ({ useIntegrationStatusLive: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock("@/features/integrations/hooks/useIntegrations", () => ({ useIntegrations: mocks.useIntegrations }))
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock("@/features/integrations/components/IntegrationTestDialog", () => ({
    IntegrationTestDialog: (props: { integrationId: string | null }) => {
        mocks.testDialog(props.integrationId)
        return null
    },
}))
vi.mock("@/features/integrations/components/IntegrationDebugDialog", () => ({
    IntegrationDebugDialog: (props: { integrationId: string | null }) => {
        mocks.debugDialog(props.integrationId)
        return null
    },
}))
vi.mock("framer-motion", () => {
    const MOTION_PROPS = new Set(["initial", "animate", "exit", "variants", "transition", "whileTap", "layout"])
    const passthrough = (tag: string) =>
        function Motion({ children, ...props }: Record<string, unknown> & { children?: React.ReactNode }) {
            const domProps = Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key)))
            return React.createElement(tag, domProps, children)
        }
    return {
        AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
        motion: { tbody: passthrough("tbody"), tr: passthrough("tr"), span: passthrough("span"), div: passthrough("div") },
    }
})

import { IntegrationList } from "@/features/integrations/components/IntegrationList"

const item = (overrides: Partial<IntegrationListItemDto>): IntegrationListItemDto => ({
    id: "smtp",
    name: "SMTP",
    description: "Envio de e-mails transacionais",
    environment: "interno",
    debugMode: false,
    health: { status: "ok" },
    canEdit: true,
    ...overrides,
})

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(false)
})

describe("IntegrationList", () => {
    it("mostra nome, descrição e ambiente de cada integração", () => {
        mocks.useIntegrations.mockReturnValue({
            data: [item({}), item({ id: "smtp", name: "Clima", description: "Previsão", environment: "externo" })],
            isLoading: false,
        })
        render(<IntegrationList />)
        const row = screen.getByText("SMTP").closest("tr")!
        expect(within(row).getByText("Envio de e-mails transacionais")).toBeTruthy()
        expect(within(row).getByText("Interno")).toBeTruthy()
        expect(within(screen.getByText("Clima").closest("tr")!).getByText("Externo")).toBeTruthy()
    })

    it("Debug fica desabilitado quando o modo debug está desligado", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: false })], isLoading: false })
        render(<IntegrationList />)
        const debug = screen.getByRole("button", { name: "Debug" })
        expect(debug.hasAttribute("disabled")).toBe(true)
    })

    it("editar navega para a página da integração; testar e debug abrem os modais", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: true })], isLoading: false })
        render(<IntegrationList />)

        fireEvent.click(screen.getByRole("button", { name: "Editar" }))
        expect(mocks.push).toHaveBeenCalledWith("/administracao/integracoes/smtp")

        fireEvent.click(screen.getByRole("button", { name: "Testar conexão" }))
        expect(mocks.testDialog).toHaveBeenLastCalledWith("smtp")

        fireEvent.click(screen.getByRole("button", { name: "Debug" }))
        expect(mocks.debugDialog).toHaveBeenLastCalledWith("smtp")
    })

    it("estado vazio em pt-BR quando não há integrações visíveis", () => {
        mocks.useIntegrations.mockReturnValue({ data: [], isLoading: false })
        render(<IntegrationList />)
        expect(screen.getByText("Nenhuma integração disponível para o seu perfil")).toBeTruthy()
    })

    it("os provedores de IA só aparecem dentro de Inteligência artificial", () => {
        mocks.useIntegrations.mockReturnValue({
            data: [item({ id: "ai", name: "Inteligência artificial", parent: null }), item({ id: "ai_gemini", name: "Gemini", parent: "ai" })],
            isLoading: false,
        })
        const { unmount } = render(<IntegrationList />)
        expect(screen.getByText("Inteligência artificial")).toBeTruthy()
        expect(screen.queryByText("Gemini")).toBeNull()
        unmount()
        render(<IntegrationList parentId="ai" />)
        expect(screen.getByText("Gemini")).toBeTruthy()
        expect(screen.queryByText("Inteligência artificial")).toBeNull()
        expect(screen.queryByText("Integrações")).toBeNull()
    })

    it("sem permissão de ver, as integrações em desenvolvimento não aparecem", () => {
        mocks.useIntegrations.mockReturnValue({ data: [], isLoading: false })
        render(<IntegrationList />)
        expect(screen.queryByText("Agentes")).toBeNull()
        expect(screen.getByText("Nenhuma integração disponível para o seu perfil")).toBeTruthy()
    })
})
