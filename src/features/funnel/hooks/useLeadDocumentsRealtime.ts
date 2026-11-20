"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { clientKeys } from "@/features/clients/hooks/useClients"
import { funnelKeys } from "./useFunnel"

const NO_CHANNELS: string[] = []

/**
 * Tempo real de UM lead fora do funil (painel do cliente no Atendimento): `lead-updated` (geração,
 * envio, entregue/lida e resultado de propostas; cotações) e `lead-moved` do lead refazem as
 * cotações, as propostas, os destinatários e a ficha. Eventos de outros leads são ignorados. Sem
 * lead (painel fechado ou contato não identificado), não assina canal nenhum.
 */
export function useLeadDocumentsRealtime(leadId: string | null, clientId: string | null) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = (payload: Record<string, unknown>) => {
        if (!leadId || payload.leadId !== leadId) return
        for (const queryKey of [funnelKeys.quotes(slug, leadId), funnelKeys.proposals(slug, leadId), funnelKeys.proposalRecipients(slug, leadId)]) void queryClient.invalidateQueries({ queryKey })
        if (clientId) void queryClient.invalidateQueries({ queryKey: clientKeys.detail(slug, clientId) })
    }
    useCompanyRealtime({ "lead-updated": refresh, "lead-moved": refresh }, leadId ? undefined : NO_CHANNELS)
}
