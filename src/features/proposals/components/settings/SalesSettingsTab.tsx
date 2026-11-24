"use client"

import { useCallback, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { FileSignature, FolderCog, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp } from "@/components/motion/presets"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useProposalCategories } from "../../hooks/useProposalCategories"
import { useProposalTemplateList } from "../../hooks/useProposalTemplates"
import { ClientHistorySettingsCard } from "./ClientHistorySettingsCard"
import { DocumentSendingSettingsCard } from "./DocumentSendingSettingsCard"
import { ProposalCategoriesDialog } from "./ProposalCategoriesDialog"
import type { ProposalTemplateDto } from "../../types"
import { ProposalTemplateEditor } from "./ProposalTemplateEditor"
import { ProposalTemplateList } from "./ProposalTemplateList"

/** O que está no editor: um modelo, um novo ou nada. */
type Selection = { kind: "modelo"; id: string } | { kind: "novo" } | null

/**
 * Configurações › Vendas (TEL-006): modelos de proposta por filial e categoria, com filtro por
 * categoria, lista, editor e prévia. "Categorias" só para quem gerencia os modelos de todas as
 * filiais (RN-037). Trocar de modelo com alterações não salvas pede confirmação (MSG-026).
 */
const ALL = "todas"

export function SalesSettingsTab() {
    const list = useProposalTemplateList()
    const categories = useProposalCategories()
    const [categoryFilter, setCategoryFilter] = useState(ALL)
    const [managing, setManaging] = useState(false)
    const [selection, setSelection] = useState<Selection>(null)
    const [pendingSelection, setPendingSelection] = useState<Selection | undefined>(undefined)
    const dirty = useRef(false)
    const onDirtyChange = useCallback((value: boolean) => {
        dirty.current = value
    }, [])

    const select = (next: Selection) => (dirty.current ? setPendingSelection(next) : setSelection(next))
    const allTemplates = list.data?.templates ?? []
    const templates = categoryFilter === ALL ? allTemplates : allTemplates.filter((item) => item.categoryId === categoryFilter)
    const categoryList = categories.data?.categorias ?? []
    const defaultCategory = categoryFilter !== ALL ? categoryFilter : (categoryList[0]?.id ?? "")
    const current = selection?.kind === "modelo" ? (allTemplates.find((item) => item.id === selection.id) ?? null) : null
    const canCreate = Boolean(list.data?.filiaisEditaveis.length)
    const editorOpen = selection?.kind === "novo" || Boolean(current)

    if (list.isLoading || categories.isLoading) return <Skeleton className="h-[420px] w-full" />
    if (list.isError) return <ErrorState title="Não foi possível carregar os modelos." onRetry={() => void list.refetch()} />

    return (
        <div className="space-y-4">
            <ClientHistorySettingsCard />
            <DocumentSendingSettingsCard />
            <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
                <Card className="space-y-3 self-start p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold">Modelos de proposta</h2>
                        {canCreate && (
                            <Button size="sm" variant="outline" onClick={() => select({ kind: "novo" })}>
                                <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> Novo modelo
                            </Button>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                            <SelectTrigger className="h-9 w-full" aria-label="Filtrar por categoria">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>Todas as categorias</SelectItem>
                                {categoryList.map((category) => (
                                    <SelectItem key={category.id} value={category.id}>
                                        {category.nome}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        {categories.data?.podeGerenciar && (
                            <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label="Gerenciar categorias" title="Categorias" onClick={() => setManaging(true)}>
                                <FolderCog className="h-4 w-4" aria-hidden />
                            </Button>
                        )}
                    </div>
                    {templates.length === 0 ? (
                        <EmptyState
                            icon={FileSignature}
                            className="py-6"
                            title={categoryFilter === ALL ? "Nenhum modelo de proposta." : "Nenhum modelo nesta categoria."}
                            description="Crie um modelo para as filiais gerarem propostas em PDF."
                        />
                    ) : (
                        <ProposalTemplateList templates={templates} selectedId={current?.id ?? null} onSelect={(template: ProposalTemplateDto) => select({ kind: "modelo", id: template.id })} />
                    )}
                </Card>
                <Card className="p-4">
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div key={selection?.kind === "modelo" ? selection.id : (selection?.kind ?? "vazio")} variants={fadeUp} initial="hidden" animate="visible" exit="exit">
                            {editorOpen ? (
                                <ProposalTemplateEditor
                                    template={current}
                                    list={list.data}
                                    onSaved={(saved) => setSelection({ kind: "modelo", id: saved.id })}
                                    onDeleted={() => setSelection(null)}
                                    onDirtyChange={onDirtyChange}
                                    categories={categoryList}
                                    defaultCategory={defaultCategory}
                                />
                            ) : (
                                <EmptyState icon={FileSignature} title="Escolha um modelo para ver ou editar." description="O modelo define a categoria, a imagem do topo e o texto das propostas da filial. Validade e pagamento são informados em cada proposta." />
                            )}
                        </motion.div>
                    </AnimatePresence>
                </Card>
                <ProposalCategoriesDialog open={managing} onOpenChange={setManaging} categories={categoryList} />
                <UnsavedChangesDialog
                    open={pendingSelection !== undefined}
                    onContinue={() => setPendingSelection(undefined)}
                    onDiscard={() => {
                        dirty.current = false
                        setSelection(pendingSelection ?? null)
                        setPendingSelection(undefined)
                    }}
                />
            </div>
        </div>
    )
}
