"use client"

import { useMemo } from "react"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"

/**
 * UFs das filiais escolhidas no formulário da oferta (as do preço, ADR 0004): "todas" = UFs das
 * filiais da empresa; vazio = empresa sem filiais (Todas as UFs). `null` enquanto as filiais carregam.
 */
export function useOfferUfs(filiais: "todas" | string[] | undefined): string[] | null {
    const branches = useCompanyBranches("offers")
    return useMemo(() => {
        if (!branches.data) return null
        const chosen = filiais === "todas" || filiais === undefined ? branches.data : branches.data.filter((branch) => filiais.includes(branch.id))
        return [...new Set(chosen.map((branch) => branch.uf))].sort()
    }, [branches.data, filiais])
}
