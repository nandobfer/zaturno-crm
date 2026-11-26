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
        motion: { ul: passthrough("ul"), li: passthrough("li"), span: passthrough("span"), div: passthrough("div") },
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
    configured: true,
    ...overrides,
})

beforeEach(() => {
    vi.clearAllMocks()
    mocks.can.mockReturnValue(false)
})

describe("IntegrationList", () => {
    it("no celular a descrição aparece inteira, quebrando a linha; a partir de 640 px continua cortada (ZC-57)", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ description: "Envio de e-mails transacionais pelo servidor SMTP da empresa" })], isLoading: false, isError: false, refetch: vi.fn() })
        render(<IntegrationList />)
        const description = screen.getByText("Envio de e-mails transacionais pelo servidor SMTP da empresa")
        expect(description.classList.contains("truncate")).toBe(false)
        expect(description.classList.contains("sm:truncate")).toBe(true)
        expect(description.classList.contains("break-words")).toBe(true)
    })

    it("mostra nome, descrição e ambiente de cada integração", () => {
        mocks.useIntegrations.mockReturnValue({
            data: [item({}), item({ id: "smtp", name: "Clima", description: "Previsão", environment: "externo" })],
            isLoading: false,
        })
        render(<IntegrationList />)
        const row = screen.getByText("SMTP").closest("li")!
        expect(within(row).getByText("Envio de e-mails transacionais")).toBeTruthy()
        expect(within(row).getByText("Interno")).toBeTruthy()
        expect(within(screen.getByText("Clima").closest("li")!).getByText("Externo")).toBeTruthy()
    })

    it("Debug fica desabilitado quando o modo debug está desligado", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: false })], isLoading: false })
        render(<IntegrationList />)
        const debug = screen.getByRole("button", { name: "Debug" })
        expect(debug.hasAttribute("disabled")).toBe(true)
    })

    it("clicar no item navega para a página da integração; não há mais botão Editar", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: true })], isLoading: false })
        render(<IntegrationList />)

        expect(screen.queryByRole("button", { name: "Editar" })).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: "Abrir SMTP" }))
        expect(mocks.push).toHaveBeenCalledWith("/administracao/integracoes/smtp")
    })

    it("clicar na bolinha de status também abre a integração", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({})], isLoading: false })
        render(<IntegrationList />)
        fireEvent.click(screen.getByLabelText("Conectado"))
        expect(mocks.push).toHaveBeenCalledWith("/administracao/integracoes/smtp")
    })

    it("o item tem só o botão de abrir, o chevron e as ações Testar conexão e Debug", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: true })], isLoading: false })
        render(<IntegrationList />)
        const row = screen.getByText("SMTP").closest("li")!
        const names = within(row)
            .getAllByRole("button")
            .map((button) => button.getAttribute("aria-label"))
        expect(names).toEqual(["Abrir SMTP", "Testar conexão", "Debug"])
        expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull()
    })

    it("o alvo do item é um botão nativo habilitado, antes das ações na ordem de Tab", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: true })], isLoading: false })
        render(<IntegrationList />)
        const open = screen.getByRole("button", { name: "Abrir SMTP" })
        expect(open.tagName).toBe("BUTTON")
        expect(open.getAttribute("type")).toBe("button")
        expect(open.hasAttribute("disabled")).toBe(false)
        const test = screen.getByRole("button", { name: "Testar conexão" })
        expect(open.compareDocumentPosition(test) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it("teclado: o item recebe foco e é um botão nativo (Enter e Espaço ativam o clique, que navega)", () => {
        // O happy-dom não sintetiza o clique de Enter/Espaço; o navegador o faz em todo <button> habilitado.
        // Aqui: foco alcança o botão, nenhum keydown é cancelado e o clique dele navega.
        mocks.useIntegrations.mockReturnValue({ data: [item({})], isLoading: false })
        render(<IntegrationList />)
        const open = screen.getByRole("button", { name: "Abrir SMTP" })
        open.focus()
        expect(document.activeElement).toBe(open)
        expect(fireEvent.keyDown(open, { key: "Enter" })).toBe(true)
        expect(fireEvent.keyDown(open, { key: " " })).toBe(true)
        fireEvent.click(open)
        expect(mocks.push).toHaveBeenCalledWith("/administracao/integracoes/smtp")
    })

    it("Testar conexão e Debug abrem os modais sem navegar", () => {
        mocks.useIntegrations.mockReturnValue({ data: [item({ debugMode: true })], isLoading: false })
        render(<IntegrationList />)

        fireEvent.click(screen.getByRole("button", { name: "Testar conexão" }))
        expect(mocks.testDialog).toHaveBeenLastCalledWith("smtp")

        fireEvent.click(screen.getByRole("button", { name: "Debug" }))
        expect(mocks.debugDialog).toHaveBeenLastCalledWith("smtp")
        expect(mocks.push).not.toHaveBeenCalled()
    })

    it("selo Não configurado só quando faltam campos obrigatórios", () => {
        mocks.useIntegrations.mockReturnValue({
            data: [item({ id: "smtp", name: "SMTP", configured: false }), item({ id: "pusher", name: "Pusher", configured: true })],
            isLoading: false,
        })
        render(<IntegrationList />)
        expect(within(screen.getByText("SMTP").closest("li")!).getByText("Não configurado")).toBeTruthy()
        expect(within(screen.getByText("Pusher").closest("li")!).queryByText("Não configurado")).toBeNull()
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
