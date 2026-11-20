"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, ChevronRight } from "lucide-react"
import { countNodeLeaves, getNodeState, isPermissionLeaf, type PermissionBranchDef, type PermissionNodeDef } from "@nandobfer/perfix"
import { cn } from "@/lib/utils"
import { catalog } from "@/lib/permissions/catalog"
import { PermissionCheckbox } from "./PermissionCheckbox"
import { PermissionTreeNode } from "./PermissionTreeNode"

interface PermissionModuleCardProps {
    module: PermissionBranchDef
    selected: ReadonlySet<string>
    onToggle: (node: PermissionNodeDef, next: boolean) => void
    expanded: boolean
    onExpandedChange: (next: boolean) => void
    readOnly?: boolean
}

/**
 * Um módulo do catálogo, com disclosure próprio (copiado do Smart Desk).
 *
 * Não usa o `Accordion`: o trigger do Radix é um `<button>` e o checkbox do módulo precisa ficar
 * na mesma linha — daria botão dentro de botão. A área do checkbox para a propagação, senão
 * marcar um módulo o abriria junto.
 */
export function PermissionModuleCard({ module, selected, onToggle, expanded, onExpandedChange, readOnly = false }: PermissionModuleCardProps) {
    const state = getNodeState(catalog, module, selected)
    const { marked, total } = countNodeLeaves(catalog, module, selected)

    return (
        <div
            className={cn(
                "shrink-0 overflow-hidden rounded-lg border transition-colors",
                module.sensitive
                    ? "border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning"
                    : "border-default bg-surface-raised",
            )}
        >
            <div
                role="button"
                tabIndex={0}
                aria-expanded={expanded}
                onClick={() => onExpandedChange(!expanded)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault()
                        onExpandedChange(!expanded)
                    }
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left hover:bg-neutral-subtle-hovered"
            >
                <span onClick={(event) => event.stopPropagation()} className="inline-flex">
                    <PermissionCheckbox state={state} onChange={(next) => onToggle(module, next)} disabled={readOnly} aria-label={module.label} />
                </span>

                <span className="flex-1 text-sm font-semibold text-default">{module.label}</span>

                {module.sensitive && (
                    <AlertTriangle className="h-4 w-4 text-warning" aria-label="Módulo com permissões sensíveis" />
                )}

                <span
                    className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                        marked === 0 ? "bg-neutral text-subtlest" : "bg-primary/10 text-primary",
                    )}
                >
                    {marked}/{total}
                </span>

                <motion.span animate={{ rotate: expanded ? 90 : 0 }} transition={{ duration: 0.2 }} className="inline-flex">
                    <ChevronRight className="h-4 w-4 text-subtlest" />
                </motion.span>
            </div>

            <AnimatePresence initial={false}>
                {expanded && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
                        className="overflow-hidden"
                    >
                        <div className="border-t border-default px-3 py-2">
                            {module.description && <p className="mb-2 text-[11px] text-subtlest">{module.description}</p>}
                            {module.children.map((child) => (
                                <PermissionTreeNode
                                    key={isPermissionLeaf(child) ? child.key : child.id}
                                    node={child}
                                    selected={selected}
                                    onToggle={onToggle}
                                    readOnly={readOnly}
                                />
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
