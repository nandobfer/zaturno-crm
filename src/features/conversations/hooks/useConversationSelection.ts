"use client"

import { useCallback, useMemo, useState } from "react"
import { toast } from "sonner"
import { api, apiErrorMessage } from "@/lib/api"
import type { ApiResponse } from "@/lib/types/api"
import { unwrapApi } from "@/features/clients/hooks/useClients"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { bolsaoCitiesParam, type ConversationListFilters } from "./useConversations"

/**
 * Modo "Selecionar" da lista: conversas marcadas para atribuir/transferir em lote.
 * "Selecionar todas" busca no servidor os ids de TODAS as conversas do filtro (não só as carregadas).
 * Trocar o filtro limpa a seleção.
 */
export function useConversationSelection(filters: ConversationListFilters) {
    const slug = useCompanySlug()
    const [active, setActive] = useState(false)
    const [loadingAll, setLoadingAll] = useState(false)
    const filterKey = JSON.stringify(filters)
    // A seleção fica presa ao filtro em que foi feita: outro filtro = seleção vazia.
    const [state, setState] = useState<{ key: string; ids: ReadonlySet<string> }>(() => ({ key: filterKey, ids: new Set() }))
    const selected = useMemo<ReadonlySet<string>>(() => (state.key === filterKey ? state.ids : new Set()), [state, filterKey])
    const setSelected = useCallback((ids: ReadonlySet<string>) => setState({ key: filterKey, ids }), [filterKey])

    const toggle = useCallback(
        (id: string) => {
            const next = new Set(selected)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            setSelected(next)
        },
        [selected, setSelected],
    )

    const clear = useCallback(() => setSelected(new Set()), [setSelected])

    const exit = useCallback(() => {
        setActive(false)
        setSelected(new Set())
    }, [setSelected])

    const selectAll = useCallback(async () => {
        setLoadingAll(true)
        try {
            const data = unwrapApi(
                (
                    await api.get<ApiResponse<{ ids: string[] }>>(`/${slug}/conversations/ids`, {
                        params: {
                            busca: filters.busca || undefined,
                            filtro: filters.filtro === "todas" ? undefined : filters.filtro,
                            filial: filters.filial.length ? filters.filial.join(",") : undefined,
                            responsavel: filters.responsavel.length ? filters.responsavel.join(",") : undefined,
                            numero: filters.numero.length ? filters.numero.join(",") : undefined,
                            agente: filters.agente || undefined,
                            minhas: filters.minhas || undefined,
                            cidade: bolsaoCitiesParam(filters),
                        },
                    })
                ).data,
            )
            setSelected(new Set(data.ids))
        } catch (error) {
            toast.error(apiErrorMessage(error, "Não foi possível selecionar todas as conversas"))
        } finally {
            setLoadingAll(false)
        }
    }, [slug, filters, setSelected])

    const ids = useMemo(() => [...selected], [selected])
    return { active, setActive, selected, ids, toggle, clear, exit, selectAll, loadingAll }
}
