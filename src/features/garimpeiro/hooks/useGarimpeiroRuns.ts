"use client"

import { useEffect } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse, PaginatedResponse } from "@/lib/types/api"
import { acquireChannel, isPusherClientAvailable, releaseChannel } from "@/lib/pusher/client"
import { integrationChannel } from "@/lib/pusher/channel-names"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { GARIMPEIRO_RUN_EVENT } from "../constants"
import type { GarimpeiroRunDto } from "../types"
import { RUNS_PAGE_SIZE } from "../utils/runs-query"
import { garimpeiroKeys } from "./keys"

/** Escopo do histórico de execuções: a empresa aberta (Configurações) ou todas (aba global da IA). */
export type RunsScope = { kind: "empresa"; slug: string } | { kind: "global"; empresa: string | null }

export type RunDetailDto = GarimpeiroRunDto & { passos: Array<{ em: string; tipo: "ferramenta" | "aviso" | "erro"; rotulo: string; detalhe: string; durationMs: number | null }> }

const basePath = (scope: RunsScope) => (scope.kind === "empresa" ? `/${scope.slug}/settings/garimpeiro/runs` : "/ai/garimpeiro/runs")
const listKey = (scope: RunsScope, page: number, status: string | null) => (scope.kind === "empresa" ? garimpeiroKeys.runs(scope.slug, page, status) : garimpeiroKeys.globalRuns(page, scope.empresa, status))

export function useGarimpeiroRuns(scope: RunsScope, page: number, status: string | null) {
    return useQuery({
        queryKey: listKey(scope, page, status),
        queryFn: async () => {
            const { data } = await api.get<PaginatedResponse<GarimpeiroRunDto>>(basePath(scope), {
                params: { page, pageSize: RUNS_PAGE_SIZE, ...(status ? { status } : {}), ...(scope.kind === "global" && scope.empresa ? { empresa: scope.empresa } : {}) },
            })
            return { items: data.data ?? [], total: data.pagination?.total ?? 0 }
        },
        placeholderData: keepPreviousData,
        enabled: scope.kind === "global" || Boolean(scope.slug),
    })
}

export function useGarimpeiroRun(scope: RunsScope, runId: string | null) {
    return useQuery({
        queryKey: scope.kind === "empresa" ? garimpeiroKeys.run(scope.slug, runId ?? "") : garimpeiroKeys.globalRun(runId ?? ""),
        queryFn: async () => unwrapApi((await api.get<ApiResponse<RunDetailDto>>(`${basePath(scope)}/${runId}`)).data),
        enabled: Boolean(runId),
    })
}

/** Tempo real: execução enfileirada, iniciada ou concluída → recarrega o histórico do escopo. */
export function useGarimpeiroRunsRealtime(scope: RunsScope) {
    const queryClient = useQueryClient()
    const prefix = scope.kind === "empresa" ? garimpeiroKeys.company(scope.slug) : garimpeiroKeys.global
    useCompanyRealtime({ [GARIMPEIRO_RUN_EVENT]: () => void queryClient.invalidateQueries({ queryKey: prefix }) }, scope.kind === "empresa" ? undefined : [])
    useEffect(() => {
        if (scope.kind !== "global" || !isPusherClientAvailable()) return
        const name = integrationChannel("ai")
        const channel = acquireChannel(name)
        const onRun = () => void queryClient.invalidateQueries({ queryKey: garimpeiroKeys.global })
        channel.bind(GARIMPEIRO_RUN_EVENT, onRun)
        return () => {
            channel.unbind(GARIMPEIRO_RUN_EVENT, onRun)
            releaseChannel(name)
        }
    }, [queryClient, scope.kind])
}
