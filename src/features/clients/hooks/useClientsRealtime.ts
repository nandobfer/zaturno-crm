"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { CUSTOM_FIELDS_EVENT } from "@/features/custom-fields/constants"
import { DATA_SOURCES_EVENT } from "@/features/data-sources/constants"
import { PURCHASE_PROFILE_EVENT, PURCHASE_STATUS_EVENT } from "../constants"
import { CLIENT_BOLSAO_EVENT } from "../utils/client-bolsao"
import { clientKeys } from "./useClients"
import { CLIENTS_IMPORTANCE_EVENT } from "@/features/client-importance/constants"

/**
 * Tempo real dos clientes: `clients-synced` (sincronização da fonte), a troca da fonte (`data-sources-updated`)
 * a configuração da ficha (campos e painéis, `custom-fields-updated`) e a regra da situação de compra
 * (`purchase-status-updated`) a entrada/saída do Bolsão (`client-bolsao-changed`) e o recálculo da Importância (`clients-importance-updated`) invalidam tudo sob `["clients", slug]` — lista, ficha, painéis e status.
 * Montado no `CompanyShell` (área toda da empresa): quem sincroniza em Configurações e volta para a ficha
 * não vê o cache antigo (as consultas fora da tela ficam desatualizadas e refazem ao voltar).
 */
export function useClientsRealtime() {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: clientKeys.all(slug) })
    useCompanyRealtime({ "clients-synced": refresh, [DATA_SOURCES_EVENT]: refresh, [CUSTOM_FIELDS_EVENT]: refresh, [PURCHASE_STATUS_EVENT]: refresh, [PURCHASE_PROFILE_EVENT]: refresh, [CLIENT_BOLSAO_EVENT]: refresh, [CLIENTS_IMPORTANCE_EVENT]: refresh })
}
