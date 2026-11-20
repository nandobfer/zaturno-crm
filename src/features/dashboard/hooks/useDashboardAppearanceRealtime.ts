"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"

/** Configuração dos dashboards alterada (indicadores de volume ou prazo): refaz as consultas abertas. */
export function useDashboardAppearanceRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    useCompanyRealtime({
        "dashboard-settings-updated": () => {
            void queryClient.invalidateQueries({ queryKey: ["dashboard", slug] })
        },
    })
}
