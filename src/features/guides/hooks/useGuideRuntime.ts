"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { matchGuideRoute } from "../utils/route-match"
import { GUIDE_WINDOW } from "@/lib/integrations/catalog"
import type { GuideCurrentDto, GuideRuntimeDto, GuideWindowDto } from "../types"
import { guidesKeys } from "./guides-keys"

/** Guia da tela aberta (ZC-24). Só consulta caminhos do catálogo; fora dele (telas públicas) não há requisição. */
export function useGuideForRoute(pathname: string, slug: string | null, enabled = true) {
    const match = matchGuideRoute(pathname)
    return useQuery({
        queryKey: guidesKeys.current(pathname),
        enabled: enabled && Boolean(match),
        staleTime: 60_000,
        retry: false,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideCurrentDto>>("/guides/atual", { params: { caminho: pathname, ...(slug ? { slug } : {}) } })).data),
    })
}

export const DEFAULT_GUIDE_WINDOW: GuideWindowDto = { largura: GUIDE_WINDOW.largura.padrao, altura: GUIDE_WINDOW.altura.padrao }

/**
 * Tamanho do painel do guia (integração Guias); com falha, o padrão. `settled`: a consulta terminou (deu certo ou
 * não) — o guia só abre depois disso, para o painel nascer no tamanho configurado, sem saltar.
 */
export function useGuideWindow(enabled = true): { size: GuideWindowDto; settled: boolean } {
    const query = useQuery({
        queryKey: guidesKeys.window(),
        enabled,
        staleTime: 5 * 60_000,
        retry: false,
        queryFn: async () => unwrapApi((await api.get<ApiResponse<GuideWindowDto>>("/guides/janela")).data),
    })
    return { size: query.data ?? DEFAULT_GUIDE_WINDOW, settled: query.isSuccess || query.isError }
}

export const fetchRuntimeGuide = async (id: string) => unwrapApi((await api.get<ApiResponse<GuideRuntimeDto>>(`/guides/${id}`)).data)

export function useFetchRuntimeGuide() {
    const queryClient = useQueryClient()
    return (id: string) => queryClient.fetchQuery({ queryKey: guidesKeys.runtime(id), queryFn: () => fetchRuntimeGuide(id), staleTime: 0 })
}

/** Guia aberto de fato: grava "já viu" e garante a sessão do guia no assistente. */
export function useMarkGuideOpened() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (input: { id: string; versao: number; slug: string | null }) =>
            unwrapApi((await api.post<ApiResponse<{ sessaoId: string }>>(`/guides/${input.id}/aberto`, { versao: input.versao, slug: input.slug })).data),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [...guidesKeys.all, "current"] })
            void queryClient.invalidateQueries({ queryKey: ["assistant", "sessions"] })
        },
    })
}

/** Elementos do guia não encontrados na tela (aviso do editor). Falha silenciosa: é diagnóstico, nunca trava o guia. */
export async function reportMissingTargets(id: string, versao: number, alvos: string[]): Promise<void> {
    if (!alvos.length) return
    await api.post(`/guides/${id}/alvos-ausentes`, { versao, alvos }).catch(() => undefined)
}
