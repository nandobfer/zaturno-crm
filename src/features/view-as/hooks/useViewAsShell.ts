"use client"

import { useCallback } from "react"
import { usePathname } from "next/navigation"
import { useViewAs } from "@nandobfer/perfix/react"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { companySlugFromPath } from "../utils/view-as-navigation"
import { useViewAsMenu } from "./useViewAsMenu"

/**
 * O que a casca (`AppShell`) precisa do "Visualizar como": se o seletor é montado (coringa
 * REAL), o estado do menu, a empresa da URL e se falta escolher a filial nesta empresa.
 */
export function useViewAsShell() {
    const pathname = usePathname()
    const currentSlug = companySlugFromPath(pathname)
    const { data: me } = useCurrentUser()
    const { state } = useViewAs()
    const menu = useViewAsMenu()

    const simulacao = me?.simulacao ?? null
    const currentCompanyId = currentSlug ? (me?.empresas.find((company) => company.slug === currentSlug)?.id ?? null) : null
    const needsBranch = Boolean(
        state?.viewAs.tipo === "cargo" && simulacao?.restringeFilial && currentCompanyId && simulacao.filial?.companyId !== currentCompanyId,
    )

    const { openBranchStep } = menu
    const chooseBranch = useCallback(() => {
        if (state?.viewAs.tipo !== "cargo") return
        openBranchStep({ id: state.viewAs.roleId, slug: "", nome: state.label.alvo, cor: "cinza", posicao: 0, escopos: ["filial"], coringa: false })
    }, [openBranchStep, state])

    return {
        canSimulate: me?.realIsAdministrator === true,
        menu,
        currentSlug,
        needsBranch,
        chooseBranch,
    }
}
