"use client"

import { useMemo, useState } from "react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { ChevronRight } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { Card } from "@/components/zaturno/card"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { ErrorState } from "@/components/feedback/ErrorState"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { useAssistantToolCatalog } from "../../hooks/useAssistantSettings"
import { buildAssistantToolTree, confirmationLocked, nextConfirmationOverrides, toolConfirms, type AssistantToolGroupNode } from "../../tool-tree"

const RISK_LABELS = { read: "Leitura", write: "Altera dados", destructive: "Irreversível" } as const

/**
 * Ferramentas (cópia da árvore do Agente Opex): as do MCP do Zaturno (fonte única, ZC-19) e as próprias do
 * assistente. Ligar aqui não dá permissão a ninguém: cada pessoa só usa as que o perfil dela permite.
 */
export function AssistantToolsSection({ form, readOnly }: { form: UseFormReturn<AssistantFeatureSettings>; readOnly: boolean }) {
    const catalog = useAssistantToolCatalog()
    const disabled = useWatch({ control: form.control, name: "disabledTools" })
    const overrides = useWatch({ control: form.control, name: "confirmationOverrides" })
    const tree = useMemo(() => buildAssistantToolTree(catalog.data ?? []), [catalog.data])

    if (catalog.isLoading) return <Skeleton shape="rect" height="16rem" />
    if (catalog.isError) return <ErrorState title="Não foi possível carregar as ferramentas" onRetry={() => void catalog.refetch()} />

    const setDisabled = (names: string[], off: boolean) => {
        const next = new Set(disabled)
        for (const name of names) {
            if (off) next.add(name)
            else next.delete(name)
        }
        form.setValue("disabledTools", [...next], { shouldDirty: true, shouldValidate: true })
    }

    return (
        <Card title="Ferramentas" description="Ligadas valem para todos, mas cada pessoa só usa as que o perfil dela permite (as mesmas permissões das telas). As irreversíveis pedem confirmação no chat.">
            <div className="space-y-2">
                {tree.map((node) => (
                    <ToolGroup
                        key={node.group}
                        node={node}
                        disabled={new Set(disabled)}
                        overrides={overrides}
                        readOnly={readOnly}
                        onToggle={setDisabled}
                        onConfirmChange={(tool, confirms) => form.setValue("confirmationOverrides", nextConfirmationOverrides(tool, overrides, confirms), { shouldDirty: true })}
                    />
                ))}
            </div>
        </Card>
    )
}

interface ToolGroupProps {
    node: AssistantToolGroupNode
    disabled: ReadonlySet<string>
    overrides: Record<string, boolean>
    readOnly: boolean
    onToggle: (names: string[], off: boolean) => void
    onConfirmChange: (tool: AssistantToolGroupNode["tools"][number], confirms: boolean) => void
}

function ToolGroup({ node, disabled, overrides, readOnly, onToggle, onConfirmChange }: ToolGroupProps) {
    const [open, setOpen] = useState(false)
    const on = node.tools.filter((tool) => !disabled.has(tool.name)).length
    return (
        <div className="rounded-md border">
            <div className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium">
                    <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.15 }} aria-hidden>
                        <ChevronRight className="h-4 w-4" />
                    </motion.span>
                    <span className="truncate">{node.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                        {on}/{node.tools.length}
                    </span>
                </button>
                <Switch label={`Ligar todas de ${node.label}`} isLabelHidden checked={on > 0} disabled={readOnly} onCheckedChange={(value) => onToggle(node.tools.map((tool) => tool.name), !value)} />
            </div>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="divide-y overflow-hidden border-t">
                        {node.tools.map((tool) => (
                            <li key={tool.name} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium">{tool.title}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {RISK_LABELS[tool.risk]}
                                        {confirmationLocked(tool) ? " (sempre pede confirmação)" : ""} · {tool.permissions.length ? `Perfil: ${tool.permissions.join(", ")}` : "Qualquer pessoa logada"}
                                    </p>
                                </div>
                                <Switch
                                    label={`Pede confirmação: ${tool.title}`}
                                    isLabelHidden
                                    checked={toolConfirms(tool, overrides)}
                                    disabled={readOnly || disabled.has(tool.name) || confirmationLocked(tool)}
                                    title={confirmationLocked(tool) ? "Ações irreversíveis sempre pedem confirmação" : undefined}
                                    onCheckedChange={(value) => onConfirmChange(tool, value)}
                                />
                                <Switch label={`Ligar ${tool.title}`} isLabelHidden checked={!disabled.has(tool.name)} disabled={readOnly} onCheckedChange={(value) => onToggle([tool.name], !value)} />
                            </li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
        </div>
    )
}
