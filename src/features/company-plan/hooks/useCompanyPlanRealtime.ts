"use client"

import { useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime, type RealtimeHandlers } from "@/lib/pusher/useCompanyRealtime"
import { COMPANY_PLAN_CHANGED_EVENT, PLAN_USAGE_UPDATED_EVENT } from "../constants"
import { companyPlanKeys } from "./company-plan-keys"
import { COMPANY_BILLING_CHANGED_EVENT } from "@/features/billing/constants"

/**
 * Consumo, plano ou cobrança da empresa mudou (canal privado da empresa, payload mínimo): refaz as consultas do Meu
 * plano, da página de planos e da cobrança (ZC-23).
 */
export function useCompanyPlanRealtime(enabled = true) {
    const queryClient = useQueryClient()
    const handlers = useMemo((): RealtimeHandlers => {
        const refresh = () => void queryClient.invalidateQueries({ queryKey: companyPlanKeys.all })
        return enabled ? { [PLAN_USAGE_UPDATED_EVENT]: refresh, [COMPANY_PLAN_CHANGED_EVENT]: refresh, [COMPANY_BILLING_CHANGED_EVENT]: refresh } : {}
    }, [enabled, queryClient])
    useCompanyRealtime(handlers)
}
