"use client"

import { useMemo, useState } from "react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { ChevronRight } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { EmptyState } from "@/components/zaturno/empty-state"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { Switch } from "@/components/zaturno/switch"
import { ErrorState } from "@/components/feedback/ErrorState"
import { urlFilterCodecs, useUrlFilters } from "@/features/cadastros/hooks/useUrlFilters"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useAssistantToolCatalog } from "../../hooks/useAssistantSettings"
import { buildAssistantToolTree, confirmationLocked, enableLocked, filterAssistantToolTree, nextConfirmationOverrides, toolConfirms, type AssistantToolGroupNode } from "../../tool-tree"

const RISK_LABELS = { read: "Leitura", write: "Altera dados", destructive: "Irreversível" } as const

/** Busca da lista de ferramentas na URL (`?ferramenta=`; vazia é omitida), pelo `useUrlFilters` das listas. */
export const TOOL_SEARCH_PARAM = "ferramenta"
const SEARCH_DEFAULTS = { [TOOL_SEARCH_PARAM]: "" }
const SEARCH_SCHEMA = { [TOOL_SEARCH_PARAM]: urlFilterCodecs.string() }

function useToolSearch(): [string, (next: string) => void] {
    const [values, setValues] = useUrlFilters(SEARCH_DEFAULTS, SEARCH_SCHEMA)
    return [values[TOOL_SEARCH_PARAM], (next) => setValues({ [TOOL_SEARCH_PARAM]: next })]
}

/**
 * Ferramentas (cópia da árvore do Agente Opex): as do MCP do Zaturno (fonte única, ZC-19) e as próprias do
 * assistente, com busca por nome, descrição e grupo. Ligar aqui não dá permissão a ninguém: cada pessoa só usa as que
 * o perfil dela permite.
 */
export function AssistantToolsSection({ form, readOnly }: { form: UseFormReturn<AssistantFeatureSettings>; readOnly: boolean }) {
    const catalog = useAssistantToolCatalog()
    const disabled = useWatch({ control: form.control, name: "disabledTools" })
    const overrides = useWatch({ control: form.control, name: "confirmationOverrides" })
    const tree = useMemo(() => buildAssistantToolTree(catalog.data ?? []), [catalog.data])
    const [query, setQuery] = useToolSearch()
    const filtered = useMemo(() => filterAssistantToolTree(tree, query), [tree, query])
    const searching = query.trim().length > 0
    const found = filtered.reduce((total, node) => total + node.tools.length, 0)

    if (catalog.isLoading) return <Skeleton shape="rect" height="16rem" />
    if (catalog.isError) return <ErrorState title="Não foi possível carregar as ferramentas" onRetry={() => void catalog.refetch()} />

    const setDisabled = (names: string[], off: boolean) => {
        const next = new Set(disabled)
        for (const name of names) {
            if (enableLocked({ name })) continue
            if (off) next.add(name)
            else next.delete(name)
        }
        form.setValue("disabledTools", [...next], { shouldDirty: true, shouldValidate: true })
    }

    return (
        <Card title="Ferramentas" description="Ligadas valem para todos, mas cada pessoa só usa as que o perfil dela permite (as mesmas permissões das telas). As irreversíveis pedem confirmação no chat.">
            <div className="space-y-3">
                <div {...guideTarget("assistente.ferramentas.busca")}>
                    <Search
                        label="Buscar ferramenta"
                        placeholder="Buscar por nome, o que faz ou grupo"
                        value={query}
                        onValueChange={setQuery}
                        resultsText={searching ? `${found} ${found === 1 ? "ferramenta encontrada" : "ferramentas encontradas"}` : ""}
                        clearLabel="Limpar busca"
                    />
                </div>
                {searching && found === 0 ? (
                    <EmptyState
                        size="sm"
                        icon="file-search"
                        title="Nenhuma ferramenta encontrada"
                        description={`Nada com “${query.trim()}”. Tente outro termo, como “whatsapp”, “agente” ou “campos”.`}
                        action={
                            <Button appearance="default" onClick={() => setQuery("")}>
                                Limpar busca
                            </Button>
                        }
                    />
                ) : (
                    <div className="space-y-2">
                        {filtered.map((node) => (
                            <ToolGroup
                                key={node.group}
                                node={node}
                                groupTools={tree.find((full) => full.group === node.group)?.tools ?? node.tools}
                                disabled={new Set(disabled)}
                                overrides={overrides}
                                readOnly={readOnly}
                                searching={searching}
                                onToggle={setDisabled}
                                onConfirmChange={(tool, confirms) => form.setValue("confirmationOverrides", nextConfirmationOverrides(tool, overrides, confirms), { shouldDirty: true })}
                            />
                        ))}
                    </div>
                )}
            </div>
        </Card>
    )
}

interface ToolGroupProps {
    /** Grupo como aparece (com busca, só as encontradas). */
    node: AssistantToolGroupNode
    /** O grupo inteiro: o "ligar todas" vale para ele mesmo com busca. */
    groupTools: AssistantToolGroupNode["tools"]
    disabled: ReadonlySet<string>
    overrides: Record<string, boolean>
    readOnly: boolean
    /** Com busca ativa, o grupo com resultado já aparece aberto. */
    searching: boolean
    onToggle: (names: string[], off: boolean) => void
    onConfirmChange: (tool: AssistantToolGroupNode["tools"][number], confirms: boolean) => void
}

function ToolGroup({ node, groupTools, disabled, overrides, readOnly, searching, onToggle, onConfirmChange }: ToolGroupProps) {
    const [open, setOpen] = useState(false)
    const expanded = searching || open
    const on = groupTools.filter((tool) => !disabled.has(tool.name)).length
    return (
        <div className="rounded-md border">
            <div className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={expanded} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium">
                    <motion.span animate={{ rotate: expanded ? 90 : 0 }} transition={{ duration: 0.15 }} aria-hidden>
                        <ChevronRight className="h-4 w-4" />
                    </motion.span>
                    <span className="truncate">{node.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">{searching ? `${node.tools.length} ${node.tools.length === 1 ? "encontrada" : "encontradas"}` : `${on}/${groupTools.length}`}</span>
                </button>
                <Switch label={`Ligar todas de ${node.label}`} isLabelHidden checked={on > 0} disabled={readOnly} onCheckedChange={(value) => onToggle(groupTools.map((tool) => tool.name), !value)} />
            </div>
            <AnimatePresence initial={false}>
                {expanded && (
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
                                    disabled={readOnly || disabled.has(tool.name) || confirmationLocked(tool) || enableLocked(tool)}
                                    title={confirmationLocked(tool) ? "Ações irreversíveis sempre pedem confirmação" : enableLocked(tool) ? "Só procura e prepara recursos: nunca pede confirmação" : undefined}
                                    onCheckedChange={(value) => onConfirmChange(tool, value)}
                                />
                                <Switch
                                    label={`Ligar ${tool.title}`}
                                    isLabelHidden
                                    checked={enableLocked(tool) || !disabled.has(tool.name)}
                                    disabled={readOnly || enableLocked(tool)}
                                    title={enableLocked(tool) ? "Sempre ligada: é por ela que o assistente encontra as demais ferramentas" : undefined}
                                    onCheckedChange={(value) => onToggle([tool.name], !value)}
                                />
                            </li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
        </div>
    )
}
