"use client"

import { useCallback, useMemo, useState } from "react"
import { useViewAs } from "@nandobfer/perfix/react"
import type { ViewAsRoleOption } from "../schemas"

export type ViewAsStep = "roles" | "branch" | "users"

export interface ViewAsMenu {
    open: boolean
    step: ViewAsStep
    /** Perfil aguardando a escolha da filial. */
    pendingRole: ViewAsRoleOption | null
    setOpen(open: boolean): void
    goTo(step: ViewAsStep, role?: ViewAsRoleOption | null): void
    /** Abre direto na etapa da filial (ex.: faixa pedindo a filial da empresa atual). */
    openBranchStep(role: ViewAsRoleOption): void
    pickRole(role: ViewAsRoleOption, currentSlug: string | null): void
    pickBranch(branch: { id: string; nome: string }): void
    pickUser(user: { id: string; nome: string }): void
}

/** Estado do menu "Visualizar como" (aberto, etapa) e as escolhas que iniciam ou encerram a simulação. */
export function useViewAsMenu(): ViewAsMenu {
    const { start, stop, isSimulating } = useViewAs()
    const [open, setOpenState] = useState(false)
    const [step, setStep] = useState<ViewAsStep>("roles")
    const [pendingRole, setPendingRole] = useState<ViewAsRoleOption | null>(null)

    const setOpen = useCallback((next: boolean) => {
        setOpenState(next)
        if (!next) {
            setStep("roles")
            setPendingRole(null)
        }
    }, [])

    const goTo = useCallback((next: ViewAsStep, role: ViewAsRoleOption | null = null) => {
        setStep(next)
        setPendingRole(role)
    }, [])

    const openBranchStep = useCallback((role: ViewAsRoleOption) => {
        setPendingRole(role)
        setStep("branch")
        setOpenState(true)
    }, [])

    const pickRole = useCallback(
        (role: ViewAsRoleOption, currentSlug: string | null) => {
            if (role.coringa) {
                // Escolher o Administrador (coringa) = ver como eu mesmo: encerra a simulação.
                if (isSimulating) stop()
                setOpen(false)
                return
            }
            if (role.escopos.includes("filial") && currentSlug) {
                goTo("branch", role)
                return
            }
            start({ viewAs: { tipo: "cargo", roleId: role.id }, label: { alvo: role.nome } })
            setOpen(false)
        },
        [goTo, isSimulating, setOpen, start, stop],
    )

    const pickBranch = useCallback(
        (branch: { id: string; nome: string }) => {
            if (!pendingRole) return
            start({
                viewAs: { tipo: "cargo", roleId: pendingRole.id, escolhas: { filial: branch.id } },
                label: { alvo: pendingRole.nome, escolha: branch.nome },
            })
            setOpen(false)
        },
        [pendingRole, setOpen, start],
    )

    const pickUser = useCallback(
        (user: { id: string; nome: string }) => {
            start({ viewAs: { tipo: "usuario", userId: user.id }, label: { alvo: user.nome } })
            setOpen(false)
        },
        [setOpen, start],
    )

    return useMemo(
        () => ({ open, step, pendingRole, setOpen, goTo, openBranchStep, pickRole, pickBranch, pickUser }),
        [open, step, pendingRole, setOpen, goTo, openBranchStep, pickRole, pickBranch, pickUser],
    )
}
