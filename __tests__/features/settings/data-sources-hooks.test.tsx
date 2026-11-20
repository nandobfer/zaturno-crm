/** @vitest-environment happy-dom */

import React from "react"
import { act, renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn() }))
vi.mock("@/lib/api", () => ({ default: { put: mocks.put, post: mocks.post }, api: { put: mocks.put, post: mocks.post }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/lib/pusher/useCompanyRealtime", () => ({ useCompanyRealtime: vi.fn() }))
vi.mock("@/features/companies/hooks/useCompanySlug", () => ({ useCompanySlug: () => "orbita" }))

import { useChangeEntitySource } from "@/features/settings/hooks/useDataSources"

describe("trocar a fonte dos clientes", () => {
    it("desatualiza a ficha dos clientes e a aba \"Ficha do cliente\" (painéis e Dados do {fonte} vêm da fonte)", async () => {
        const queryClient = new QueryClient()
        const profileTab = ["settings", "orbita", "custom-fields"]
        const sourceStatus = ["clients", "orbita", "source-status"]
        queryClient.setQueryData(profileTab, { fonteClientes: { nome: "API de entrada" } })
        queryClient.setQueryData(sourceStatus, { fonte: "API de entrada" })
        mocks.put.mockResolvedValue({ data: { success: true, data: { entidades: [] } } })

        const { result } = renderHook(() => useChangeEntitySource(), {
            wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
        })
        await act(() => result.current.mutateAsync({ entidade: "clientes", fonte: "manual" }))

        expect(queryClient.getQueryState(profileTab)?.isInvalidated).toBe(true)
        expect(queryClient.getQueryState(sourceStatus)?.isInvalidated).toBe(true)
    })

    it("regressão #153: trocar a fonte do estoque desatualiza na hora o menu (configuração do estoque), as telas de estoque, os produtos e as campanhas", async () => {
        const queryClient = new QueryClient()
        const keys = [["stock", "orbita", "settings"], ["stock", "orbita", "matrix", {}], ["products", "orbita", "list"], ["campaigns", "orbita", "stock-demand", "x"]]
        for (const key of keys) queryClient.setQueryData(key, { ativo: false })
        mocks.put.mockResolvedValue({ data: { success: true, data: { entidades: [] } } })

        const { result } = renderHook(() => useChangeEntitySource(), {
            wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
        })
        await act(() => result.current.mutateAsync({ entidade: "estoque", fonte: "manual" }))

        for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
    })
})



