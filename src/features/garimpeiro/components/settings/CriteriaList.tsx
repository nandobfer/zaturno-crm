"use client"

import { useCallback, useEffect, useState } from "react"
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { AnimatePresence, LayoutGroup, motion } from "framer-motion"
import { ListChecks, Plus } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { guideTarget } from "@/features/guides/catalog/targets"
import { useCreateCriterion, useDeleteCriterion, useReorderCriteria, useUpdateCriterion } from "../../hooks/useGarimpeiro"
import type { CriterionInput } from "../../schemas"
import type { GarimpeiroCriterionDto, GarimpeiroSettingsDto } from "../../types"
import { CriterionInlineForm } from "./CriterionInlineForm"
import { CriterionRow } from "./CriterionRow"

/** Liga o formulário de criação ao critério que nasce dele (consolidação animada, ZC-52). */
const DRAFT_LAYOUT_ID = "garimpeiro-criterion-draft"
/** Tempo em que o critério recém-criado mantém o `layoutId` para concluir a transição. */
const CONSOLIDATE_MS = 400

type Editing = { kind: "novo" } | { kind: "editar"; id: string } | null

/**
 * Critérios da empresa alvo ideal (ZC-50): lista numerada e arrastável, com o total possível (animado) e a contagem
 * de ativos. Criar e editar acontecem na própria lista (ZC-52): o formulário inline mostra o total projetado e, ao
 * salvar, consolida no item real. Excluir só o critério que nunca pontuou; os demais são arquivados.
 */
export function CriteriaList({ data, canEdit }: { data: GarimpeiroSettingsDto; canEdit: boolean }) {
    const create = useCreateCriterion()
    const update = useUpdateCriterion()
    // Instância própria do formulário: arquivar outra linha antes da resposta não descarta o `onSuccess` que fecha o
    // formulário nem deixa o Salvar em carregamento por causa do arquivamento.
    const save = useUpdateCriterion()
    const remove = useDeleteCriterion()
    const reorder = useReorderCriteria()
    const [editing, setEditing] = useState<Editing>(null)
    const [baseline, setBaseline] = useState<string[] | null>(null)
    const [projection, setProjection] = useState<number | null>(null)
    const [deleting, setDeleting] = useState<GarimpeiroCriterionDto | null>(null)
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))
    const ids = data.criterios.map((item) => item.id)
    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return
        reorder.mutate(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
    }

    useEffect(() => {
        if (editing?.kind === "novo" || !baseline) return
        const timer = setTimeout(() => setBaseline(null), CONSOLIDATE_MS)
        return () => clearTimeout(timer)
    }, [editing, baseline])

    const open = (next: Editing) => {
        setProjection(null)
        setBaseline(next?.kind === "novo" ? ids : null)
        setEditing(next)
    }
    const close = useCallback(() => {
        setProjection(null)
        setEditing(null)
    }, [])
    const submit = (input: CriterionInput) => {
        if (editing?.kind === "novo") create.mutate(input, { onSuccess: close })
        else if (editing) save.mutate({ id: editing.id, patch: input }, { onSuccess: close })
    }
    const formProps = { total: data.totalPossivel, pending: create.isPending || save.isPending, onSubmit: submit, onCancel: close, onProjection: setProjection }
    const projected = editing && projection !== null && projection !== data.totalPossivel ? projection : null

    return (
        <Card
            icon={<ListChecks />}
            title="Empresa alvo ideal"
            description="O que faz uma empresa ser boa cliente. Cada critério atendido soma a pontuação dele."
            actions={
                <span className="text-caption text-subtle" data-testid="garimpeiro-total">
                    Total possível <AnimatedNumber value={data.totalPossivel} className="font-semibold text-default" />
                    <AnimatePresence initial={false}>
                        {projected !== null && (
                            <motion.span key="projection" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="font-semibold text-brand" data-testid="garimpeiro-total-projected">
                                {" → "}
                                <AnimatedNumber value={projected} />
                            </motion.span>
                        )}
                    </AnimatePresence>{" "}
                    · <AnimatedNumber value={data.ativos} /> {data.ativos === 1 ? "ativo" : "ativos"}
                </span>
            }
            {...guideTarget("garimpeiro.criterios")}
        >
            <LayoutGroup id="garimpeiro-criteria">
                <div className="space-y-3">
                    {data.criterios.length === 0 && editing?.kind !== "novo" ? (
                        <EmptyState icon="list-checks" title="Nenhum critério ainda" description="Cadastre o que a empresa precisa ter para ser uma boa cliente (segmento, porte, região, sinais de compra)." action={canEdit ? <Button type="button" size="sm" onClick={() => open({ kind: "novo" })}>Novo critério</Button> : undefined} />
                    ) : (
                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                                <ul className="space-y-2">
                                    <AnimatePresence initial={false}>
                                        {data.criterios.map((item, index) => (
                                            <CriterionRow
                                                key={item.id}
                                                item={item}
                                                index={index}
                                                canEdit={canEdit}
                                                dragDisabled={editing !== null}
                                                layoutId={baseline && !baseline.includes(item.id) ? DRAFT_LAYOUT_ID : undefined}
                                                editor={editing?.kind === "editar" && editing.id === item.id ? <CriterionInlineForm criterion={item} position={index + 1} {...formProps} /> : undefined}
                                                onEdit={() => open({ kind: "editar", id: item.id })}
                                                onArchive={() => update.mutate({ id: item.id, patch: { arquivado: !item.arquivado } })}
                                                onDelete={() => setDeleting(item)}
                                            />
                                        ))}
                                    </AnimatePresence>
                                </ul>
                            </SortableContext>
                        </DndContext>
                    )}
                    <AnimatePresence initial={false}>{editing?.kind === "novo" && <CriterionInlineForm key="novo" criterion={null} position={data.criterios.length + 1} layoutId={DRAFT_LAYOUT_ID} {...formProps} />}</AnimatePresence>
                    {canEdit && data.criterios.length > 0 && editing?.kind !== "novo" && (
                        <Button type="button" size="sm" onClick={() => open({ kind: "novo" })}>
                            <Plus className="size-4" aria-hidden /> Novo critério
                        </Button>
                    )}
                </div>
            </LayoutGroup>
            <ConfirmDialog
                open={deleting !== null}
                onOpenChange={(next) => !next && setDeleting(null)}
                title="Excluir o critério?"
                description={`"${deleting?.nome ?? ""}" sai da empresa alvo ideal. Ele nunca pontuou empresas, então nada do histórico se perde.`}
                confirmLabel="Excluir"
                onConfirm={() => {
                    if (deleting) remove.mutate(deleting.id)
                    setDeleting(null)
                }}
            />
        </Card>
    )
}
