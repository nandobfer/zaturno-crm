"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ChevronDown, Eye } from "lucide-react"
import { useViewAs } from "@nandobfer/perfix/react"
import { Popover } from "@/components/zaturno/popover"
import { tabSwap } from "@/components/motion/presets"
import { cn } from "@/lib/zaturno/utils"
import { useViewAsBranches, useViewAsRoles } from "../hooks/useViewAsOptions"
import type { ViewAsMenu } from "../hooks/useViewAsMenu"
import { viewAsButtonLabel } from "../utils/view-as-navigation"
import { ViewAsBranchStep } from "./ViewAsBranchStep"
import { ViewAsRoleStep } from "./ViewAsRoleStep"
import { ViewAsUserStep } from "./ViewAsUserStep"

interface ViewAsSelectorProps {
    menu: ViewAsMenu
    /** Empresa da URL (etapa da filial); `null` no início e na administração. */
    currentSlug: string | null
}

/**
 * "Visualizar como" no cabeçalho: perfis ativos (com etapa da filial quando o perfil restringe
 * filial) e a opção fixa "Selecionar usuário". Monte SÓ para quem tem o coringa real.
 */
export function ViewAsSelector({ menu, currentSlug }: ViewAsSelectorProps) {
    const reduceMotion = useReducedMotion()
    const { state } = useViewAs()
    const roles = useViewAsRoles(menu.open)
    const branches = useViewAsBranches(currentSlug, menu.open && menu.step === "branch")

    const activeRoleId = state?.viewAs.tipo === "cargo" ? state.viewAs.roleId : state ? "__usuario__" : null
    const activeUserId = state?.viewAs.tipo === "usuario" ? state.viewAs.userId : null
    const variants = reduceMotion ? undefined : tabSwap

    return (
        <Popover
            open={menu.open}
            onOpenChange={menu.setOpen}
            title="Visualizar como"
            isTitleHidden
            align="end"
            width="min(320px, calc(100vw - 2rem))"
            className="gap-0 overflow-hidden p-0"
            trigger={
                <button
                    type="button"
                    aria-label={state ? `Visualizando como ${state.label.alvo}. Trocar ou sair da simulação` : "Visualizar como outro perfil ou usuário"}
                    className={cn(
                        "flex h-8 max-w-[220px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focused",
                        state
                            ? "border-transparent bg-warning text-warning"
                            : "border-input bg-surface-raised text-default hover:bg-neutral-subtle-hovered data-[state=open]:bg-neutral-subtle-hovered",
                    )}
                >
                    <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="hidden truncate sm:inline">{viewAsButtonLabel(state)}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
                </button>
            }
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={menu.step} variants={variants} initial="hidden" animate="visible" exit="exit">
                    {menu.step === "roles" && (
                        <ViewAsRoleStep
                            roles={roles.data}
                            isLoading={roles.isPending}
                            isError={roles.isError}
                            onRetry={() => void roles.refetch()}
                            activeRoleId={activeRoleId}
                            onPickRole={(role) => menu.pickRole(role, currentSlug)}
                            onSelectUser={() => menu.goTo("users")}
                        />
                    )}
                    {menu.step === "branch" && menu.pendingRole && (
                        <ViewAsBranchStep
                            roleName={menu.pendingRole.nome}
                            branches={branches.data}
                            isLoading={branches.isPending}
                            isError={branches.isError}
                            onRetry={() => void branches.refetch()}
                            onBack={() => menu.goTo("roles")}
                            onPick={menu.pickBranch}
                        />
                    )}
                    {menu.step === "users" && <ViewAsUserStep activeUserId={activeUserId} onBack={() => menu.goTo("roles")} onPick={menu.pickUser} />}
                </motion.div>
            </AnimatePresence>
        </Popover>
    )
}
