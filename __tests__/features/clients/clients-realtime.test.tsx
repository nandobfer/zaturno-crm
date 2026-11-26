/** @vitest-environment happy-dom */

import React from "react"
import { render } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { planLimitsMock } from "../../helpers/plan-limits"

const mocks = vi.hoisted(() => ({ handlers: {} as Record<string, () => void> }))
/** Cada hook assina o canal por conta própria: o evento chama todos os que o assinam. */
const fire = (event: string) => mocks.handlers[event]!()
vi.mock("@/features/company-plan/services/plan-limits", () => planLimitsMock())
vi.mock('@/features/classificador/hooks/useClassificador', () => ({ useClassificadorStatus: () => ({ data: undefined }), useClassificadorRealtime: () => undefined }))
vi.mock('@/features/classificador/hooks/useClientClassificador', () => ({ useClientClassificador: () => ({ data: undefined }), useClassHistory: () => ({ data: [] }), useClassExplanation: () => ({ data: null }) }))
vi.mock("@/lib/pusher/useCompanyRealtime", () => ({
    useCompanyRealtime: (handlers: Record<string, () => void>) => {
        for (const [event, handler] of Object.entries(handlers)) {
            const previous = mocks.handlers[event]
            mocks.handlers[event] = previous ? () => (previous(), handler()) : handler
        }
    },
}))
vi.mock("@/features/companies/hooks/useCompanySlug", () => ({ useCompanySlug: () => "orbita" }))
vi.mock("@/features/layout/components/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock("@/features/layout/components/CompanySwitcher", () => ({ CompanySwitcher: () => null }))
// Avisos de conversa atribuída têm teste próprio; aqui só o tempo real dos clientes.
vi.mock("@/features/conversations/hooks/useConversationAssignmentNotifications", () => ({ useConversationAssignmentNotifications: () => undefined }))
vi.mock("@/features/sales-agent/hooks/useAgentHandoffNotifications", () => ({ useAgentHandoffNotifications: () => undefined }))
vi.mock("@/features/visits/hooks/useVisits", () => ({ useVisitNotifications: () => undefined, useVisitsRealtime: () => undefined, useVisitConfig: () => ({ data: undefined }) }))
vi.mock("@/features/visits/offline/useVisitOutbox", () => ({ useVisitOutboxSync: () => undefined }))
vi.mock("@/features/portfolios/hooks/usePortfolioRequests", () => ({ usePortfolioNotifications: () => undefined }))
// Central de alertas (#166) tem teste próprio; aqui o usuário não vê alertas.
vi.mock("@/features/users/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => false }) }))
vi.mock("@/features/alerts/hooks/useAlerts", () => ({ useAlertSummary: () => ({ data: undefined }), useAlertsRealtime: () => undefined }))
vi.mock("@/features/stock/hooks/useStock", async (importOriginal) => ({ ...(await importOriginal<object>()), useStockAccess: () => ({ enabled: false, isLoading: false, fonte: null }) }))

import { CompanyShell } from "@/features/layout/components/CompanyShell"

beforeEach(() => {
    mocks.handlers = {}
})

describe("tempo real dos clientes na área da empresa", () => {
    it("fora da lista de clientes (ex.: Configurações), a sincronização desatualiza a ficha guardada no cache", () => {
        const queryClient = new QueryClient()
        const detail = ["clients", "orbita", "detail", "c1"]
        const credit = ["clients", "orbita", "paineis", "c1", "credito"]
        queryClient.setQueryData(detail, { id: "c1" })
        queryClient.setQueryData(credit, { vinculado: true })

        render(
            <QueryClientProvider client={queryClient}>
                <CompanyShell slug="orbita" companyName="Órbita" logoUrl={null}>
                    <p>Configurações</p>
                </CompanyShell>
            </QueryClientProvider>,
        )
        expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(false)

        fire("clients-synced")
        expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(true)
        expect(queryClient.getQueryState(credit)?.isInvalidated).toBe(true)
    })

    it("trocar a fonte dos clientes (em outra aba ou por outra pessoa) também desatualiza a ficha", () => {
        const queryClient = new QueryClient()
        const status = ["clients", "orbita", "source-status"]
        queryClient.setQueryData(status, { fonte: "ERP" })
        render(
            <QueryClientProvider client={queryClient}>
                <CompanyShell slug="orbita" companyName="Órbita" logoUrl={null}>
                    <p>Funil</p>
                </CompanyShell>
            </QueryClientProvider>,
        )
        fire("data-sources-updated")
        expect(queryClient.getQueryState(status)?.isInvalidated).toBe(true)
    })

    it("regressão #153: trocar a fonte em qualquer tela desatualiza na hora o menu (configuração do estoque), o estoque e os produtos", () => {
        const queryClient = new QueryClient()
        const keys = [["stock", "orbita", "settings"], ["products", "orbita", "list"]]
        for (const key of keys) queryClient.setQueryData(key, { ativo: false })
        render(
            <QueryClientProvider client={queryClient}>
                <CompanyShell slug="orbita" companyName="Órbita" logoUrl={null}>
                    <p>Funil</p>
                </CompanyShell>
            </QueryClientProvider>,
        )
        for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false)
        fire("data-sources-updated")
        for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
    })
})
