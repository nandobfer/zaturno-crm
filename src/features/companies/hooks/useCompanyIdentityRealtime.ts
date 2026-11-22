"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { useCompanyRealtime } from "@/lib/pusher/useCompanyRealtime"
import { companyAllChannel, companyBranchChannel } from "@/lib/pusher/channel-names"
import { COMPANY_IDENTITY_UPDATED_EVENT } from "@/lib/companies/identity"
import { COMPANY_PLAN_CHANGED_EVENT } from "@/features/company-plan/constants"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { companyKeys } from "./useCompanies"

/**
 * Hub (#190): quando a identidade de um CRM muda (capa, logo, cor, nome, descrição…) ou o plano em vigor dele (ZC-12), recarrega os cartões e o
 * seletor de CRM e, no hub da administração (#12), a lista do cadastro. Assina o canal de cada CRM acessível conforme
 * o escopo (todo o CRM, ou as filiais do vínculo); empresas inativas ou fora do acesso não têm canal liberado.
 */
export function useCompanyIdentityRealtime(companies: readonly { id: string; filiais: string[] }[]) {
    const router = useRouter()
    const queryClient = useQueryClient()
    const { data: me } = useCurrentUser()
    const byBranch = me?.escoposRestritos.includes("filial") ?? false
    const channels = useMemo(
        () => companies.flatMap((company) => (byBranch ? company.filiais.map((filialId) => companyBranchChannel(company.id, filialId)) : [companyAllChannel(company.id)])),
        [companies, byBranch],
    )
    const reload = () => {
        router.refresh()
        void queryClient.invalidateQueries({ queryKey: ["current-user"] })
        void queryClient.invalidateQueries({ queryKey: companyKeys.all, exact: true })
    }
    useCompanyRealtime({ [COMPANY_IDENTITY_UPDATED_EVENT]: reload, [COMPANY_PLAN_CHANGED_EVENT]: reload }, me ? channels : [])
}
