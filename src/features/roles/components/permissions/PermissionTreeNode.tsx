"use client"

import { useId } from "react"
import { countNodeLeaves, getNodeState, isPermissionLeaf, type PermissionNodeDef } from "@nandobfer/perfix"
import { cn } from "@/lib/utils"
import { catalog } from "@/lib/permissions/catalog"
import { PermissionCheckbox } from "./PermissionCheckbox"

interface PermissionTreeNodeProps {
    node: PermissionNodeDef
    selected: ReadonlySet<string>
    onToggle: (node: PermissionNodeDef, next: boolean) => void
    /** Profundidade dentro do módulo. 0 = filho direto do cartão. */
    depth?: number
    readOnly?: boolean
}

/**
 * Uma linha da árvore — folha ou subgrupo, recursivamente (copiado do Smart Desk).
 *
 * A folha `view` exigida por uma ação marcada fica travada (`isRequiredView`): desmarcá-la
 * deixaria a ação sem a visualização do próprio grupo.
 */
export function PermissionTreeNode({ node, selected, onToggle, depth = 0, readOnly = false }: PermissionTreeNodeProps) {
    const state = getNodeState(catalog, node, selected)
    const checkboxId = useId()

    // Indentação por `style`: o JIT do Tailwind não gera classe montada em runtime.
    const indent = { paddingLeft: depth * 16 }

    if (isPermissionLeaf(node)) {
        const requiredByAction = catalog.isRequiredView(node.key, selected)

        return (
            <div className="flex items-start gap-2 py-1" style={indent}>
                <PermissionCheckbox
                    id={checkboxId}
                    state={state}
                    onChange={(next) => onToggle(node, next)}
                    disabled={readOnly || requiredByAction}
                    aria-label={node.label}
                    className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                        <label
                            htmlFor={checkboxId}
                            className={cn(
                                "text-sm text-default",
                                readOnly || requiredByAction ? "cursor-not-allowed" : "cursor-pointer",
                            )}
                        >
                            {node.label}
                        </label>
                    </div>
                    {node.description && <p className="text-[11px] text-subtlest">{node.description}</p>}
                </div>
            </div>
        )
    }

    const { marked, total } = countNodeLeaves(catalog, node, selected)

    return (
        // `role="group"` + `aria-label`: rótulos de folha se repetem entre subgrupos ("Visualizar").
        <div className="py-1" style={indent} role="group" aria-label={node.label}>
            <div className="flex items-start gap-2">
                <PermissionCheckbox
                    id={checkboxId}
                    state={state}
                    onChange={(next) => onToggle(node, next)}
                    disabled={readOnly}
                    aria-label={node.label}
                    className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <label
                            htmlFor={checkboxId}
                            className={cn("text-sm font-medium text-default", readOnly ? "cursor-not-allowed" : "cursor-pointer")}
                        >
                            {node.label}
                        </label>
                        <span
                            className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                                marked === 0 ? "bg-neutral text-subtlest" : "bg-primary/10 text-primary",
                            )}
                        >
                            {marked}/{total}
                        </span>
                    </div>
                    {node.description && <p className="text-[11px] text-subtlest">{node.description}</p>}
                </div>
            </div>

            <div className="mt-0.5">
                {node.children.map((child) => (
                    <PermissionTreeNode
                        key={isPermissionLeaf(child) ? child.key : child.id}
                        node={child}
                        selected={selected}
                        onToggle={onToggle}
                        depth={depth + 1}
                        readOnly={readOnly}
                    />
                ))}
            </div>
        </div>
    )
}
