"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { DATA_SOURCES_EVENT, PURCHASE_HISTORY_EVENT } from "@/features/data-sources/constants"
import { productKeys } from "@/features/products/hooks/useProducts"
import { campaignKeys } from "@/features/campaigns/hooks/useCampaigns"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { STOCK_EVENT } from "../constants"
import { useInvalidateStock } from "./useStock"

/**
 * Tempo real do estoque: `stock-updated` (saldos gravados pela API ou pela planilha) e a troca da
 * fonte em Fontes de dados chegam sem dados; o cliente refaz as consultas de estoque e a lista de
 * produtos (coluna Disponível). O histórico de compras gravado (issue #125) refaz a Demanda prevista.
 */
export function useStockRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const invalidate = useInvalidateStock()
    const refreshDemand = () => void queryClient.invalidateQueries({ queryKey: [...campaignKeys.all(slug), "stock-demand"] })
    const refresh = () => {
        invalidate()
        void queryClient.invalidateQueries({ queryKey: productKeys.all(slug) })
        refreshDemand()
    }
    useCompanyRealtime({ [STOCK_EVENT]: refresh, [DATA_SOURCES_EVENT]: refresh, [PURCHASE_HISTORY_EVENT]: refreshDemand })
}
