"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { SortableList } from "@/components/crm/sortable-list"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { plansListSchema, planThresholdsSchema, subscribeButtonTextSchema, type PlanInput, type PlanThresholds } from "@/features/plans/schemas"
import { useSavePlans } from "@/features/plans/hooks/usePlans"
import type { PlansSettingsDto } from "@/features/plans/types"
import { emptyPlan, reorderPlans, upsertPlan } from "@/features/plans/utils/plan-list"
import { PlanFormModal } from "./PlanFormModal"
import { PlanRow } from "./PlanRow"
import { PlanThresholdsField } from "./PlanThresholdsField"
import { SubscribeButtonTextField } from "./SubscribeButtonTextField"
import { useSectionDraft } from "../detail/section-draft"

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `plano-${Date.now()}`)

/**
 * Lista de planos (ordem = ordem na página inicial): adicionar, editar, ativar/inativar, reordenar e excluir. Grava a
 * lista inteira (ao menos um plano) pelo rodapé único "Desfazer"/"Salvar" da página da integração. Sem edição, só a
 * leitura.
 */
export function PlansEditor({ settings, canEdit }: { settings: PlansSettingsDto; canEdit: boolean }) {
    const save = useSavePlans()
    const [planos, setPlanos] = useState<PlanInput[]>(settings.planos)
    const [limiares, setLimiares] = useState<PlanThresholds>(settings.limiares)
    const [textoBotao, setTextoBotao] = useState(settings.textoBotaoAssinatura)
    const [editing, setEditing] = useState<{ plan: PlanInput; isNew: boolean } | null>(null)
    const [removing, setRemoving] = useState<PlanInput | null>(null)
    const [error, setError] = useState<string | null>(null)
    const dirty =
        JSON.stringify(planos) !== JSON.stringify(settings.planos) ||
        JSON.stringify(limiares) !== JSON.stringify(settings.limiares) ||
        textoBotao !== settings.textoBotaoAssinatura

    const persist = async (): Promise<boolean> => {
        const parsed = plansListSchema.safeParse(planos)
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Revise os planos")
            return false
        }
        const thresholds = planThresholdsSchema.safeParse(limiares)
        if (!thresholds.success) {
            setError(thresholds.error.issues[0]?.message ?? "Revise os limiares")
            return false
        }
        const texto = subscribeButtonTextSchema.safeParse(textoBotao)
        if (!texto.success) {
            setError(texto.error.issues[0]?.message ?? "Revise o texto do botão")
            return false
        }
        setError(null)
        try {
            await save.mutateAsync({ planos: parsed.data, limiares: thresholds.data, textoBotaoAssinatura: texto.data, version: settings.version })
            return true
        } catch {
            return false
        }
    }
    const undo = () => {
        setPlanos(settings.planos)
        setLimiares(settings.limiares)
        setTextoBotao(settings.textoBotaoAssinatura)
        setError(null)
    }
    useSectionDraft({ dirty, pending: save.isPending, save: persist, undo })
    const leave = useUnsavedChangesGuard({ dirty, enabled: canEdit, onDiscard: undo, onSave: persist })

    const row = (plan: PlanInput, drag?: Parameters<typeof PlanRow>[0]["drag"]) => (
        <PlanRow
            plan={plan}
            drag={drag}
            canEdit={canEdit}
            canRemove={planos.length > 1}
            onToggle={(ativo) => setPlanos((list) => list.map((item) => (item.id === plan.id ? { ...item, ativo } : item)))}
            onEdit={() => setEditing({ plan, isNew: false })}
            onRemove={() => setRemoving(plan)}
        />
    )

    return (
        <div className="flex flex-col gap-300">
            {planos.length === 0 ? (
                <EmptyState
                    icon="file-text"
                    title="Nenhum plano cadastrado"
                    description="Sem planos ativos, a seção Planos não aparece na página inicial."
                    action={canEdit ? <Button appearance="primary" iconBefore="plus" onClick={() => setEditing({ plan: emptyPlan(newId()), isNew: true })}>Adicionar plano</Button> : undefined}
                />
            ) : canEdit ? (
                <SortableList items={planos} getId={(plan) => plan.id} label="Planos" handleLabel={(plan) => `Arrastar o plano ${plan.nome}`} handleTooltip="Arraste para mudar a ordem na página inicial" onReorder={(ids) => setPlanos((list) => reorderPlans(list, ids))} renderItem={(plan, drag) => row(plan, drag)} />
            ) : (
                <ul className="flex flex-col gap-100" aria-label="Planos">
                    {planos.map((plan) => (
                        <li key={plan.id}>{row(plan)}</li>
                    ))}
                </ul>
            )}
            {error && (
                <p role="alert" className="text-body text-danger">
                    {error}
                </p>
            )}
            {canEdit && planos.length > 0 && (
                <div className="flex">
                    <Button iconBefore="plus" onClick={() => setEditing({ plan: emptyPlan(newId()), isNew: true })}>
                        Adicionar plano
                    </Button>
                </div>
            )}
            <PlanThresholdsField value={limiares} onChange={setLimiares} disabled={!canEdit} />
            <SubscribeButtonTextField value={textoBotao} onChange={setTextoBotao} disabled={!canEdit} />
            <PlanFormModal
                plan={editing?.plan ?? null}
                isNew={editing?.isNew ?? false}
                isCurrentDefault={Boolean(editing && planos.find((item) => item.id === editing.plan.id)?.padrao)}
                onClose={() => setEditing(null)}
                onSubmit={(plan) => {
                    setPlanos((list) => upsertPlan(list, plan))
                    setEditing(null)
                }}
            />
            <ConfirmDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title="Excluir plano?"
                description={`O plano ${removing?.nome ?? ""} sai da lista. A exclusão só vale ao salvar.`}
                confirmLabel="Excluir"
                appearance="danger"
                onConfirm={() => {
                    setPlanos((list) => list.filter((item) => item.id !== removing?.id))
                    setRemoving(null)
                }}
            />
            <UnsavedChangesDialog {...leave.dialog} />
        </div>
    )
}
