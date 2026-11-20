"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { campaignKeys } from "./useCampaigns"
import { AUDIENCE_PRESETS_EVENT } from "@/features/audience-presets/constants"

/**
 * Tempo real das campanhas: `campaign-updated` chega só com `{ campaignId, status }`; o cliente
 * refaz a lista e o detalhe afetado (canais privados da empresa, disparados pelo servidor). Histórico
 * de compras gravado ou fonte trocada (issue #125) refaz o público estimado, a demanda prevista, os
 * públicos prontos e a lista de clientes do público (#197); públicos prontos alterados refazem os cartões.
 */
export function useCampaignsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refreshPurchases = () => {
        void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "audience"] })
        void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "stock-demand"] })
        void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "ready-audiences"] })
        void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "audience-clients"] })
    }
    useCompanyRealtime({
        "purchase-history-updated": refreshPurchases,
        "data-sources-updated": refreshPurchases,
        [AUDIENCE_PRESETS_EVENT]: () => void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "ready-audiences"] }),
        "campaign-updated": (payload) => {
            void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "list"] })
            if (typeof payload.campaignId === "string") void queryClient.invalidateQueries({ queryKey: campaignKeys.detail(slug, payload.campaignId) })
        },
    })
}
