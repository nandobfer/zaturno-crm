"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { PURCHASE_PROFILE_EVENT } from "@/features/clients/constants"
import { LEADS_BULK_EVENT } from "../constants"
import { funnelKeys } from "./useFunnel"

/**
 * Tempo real do funil: `lead-moved`, `lead-assigned`, `lead-created` e `lead-updated` chegam só
 * com ids (`leads-bulk-updated`, das ações em lote, só com a contagem); o quadro e a lista são refeitos (o `layout` reposiciona os cards com animação). O escopo
 * `carteira` não tem canal próprio: a nova consulta traz só o que o usuário pode ver.
 */
export function useFunnelRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: funnelKeys.all(slug) })
    useCompanyRealtime({ "lead-moved": refresh, "lead-assigned": refresh, "lead-created": refresh, "lead-updated": refresh, [LEADS_BULK_EVENT]: refresh, [PURCHASE_PROFILE_EVENT]: refresh })
}
