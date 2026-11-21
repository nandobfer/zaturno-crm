"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { EmptyState } from "@/components/zaturno/empty-state"
import { SortableList } from "@/components/crm/sortable-list"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { plansListSchema, type PlanInput } from "@/features/plans/schemas"
import { useSavePlans } from "@/features/plans/hooks/usePlans"
import type { PlansSettingsDto } from "@/features/plans/types"
import { emptyPlan, reorderPlans, upsertPlan } from "@/features/plans/utils/plan-list"
import { PlanFormModal } from "./PlanFormModal"
import { PlanRow } from "./PlanRow"

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `plano-${Date.now()}`)

/**
 * Lista de planos (ordem = ordem na página inicial): adicionar, editar, ativar/inativar, reordenar e excluir; "Salvar"
 * grava a lista inteira (ao menos um plano). Sem edição, só a leitura.
 */
export function PlansEditor({ settings, canEdit }: { settings: PlansSettingsDto; canEdit: boolean }) {
    const save = useSavePlans()
    const [planos, setPlanos] = useState<PlanInput[]>(settings.planos)
    const [editing, setEditing] = useState<{ plan: PlanInput; isNew: boolean } | null>(null)
    const [removing, setRemoving] = useState<PlanInput | null>(null)
    const [error, setError] = useState<string | null>(null)
    const dirty = JSON.stringify(planos) !== JSON.stringify(settings.planos)

    const persist = async (): Promise<boolean> => {
        const parsed = plansListSchema.safeParse(planos)
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Revise os planos")
            return false
        }
        setError(null)
        try {
            await save.mutateAsync({ planos: parsed.data, version: settings.version })
            return true
        } catch {
            return false
        }
    }
    const leave = useUnsavedChangesGuard({ dirty, enabled: canEdit, onDiscard: () => setPlanos(settings.planos), onSave: persist })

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
            {canEdit && (
                <div className="flex flex-wrap justify-between gap-100">
                    {planos.length > 0 ? (
                        <Button iconBefore="plus" onClick={() => setEditing({ plan: emptyPlan(newId()), isNew: true })}>
                            Adicionar plano
                        </Button>
                    ) : (
                        <span />
                    )}
                    <div className="flex gap-100">
                        <Button disabled={!dirty || save.isPending} onClick={() => { setPlanos(settings.planos); setError(null) }}>
                            Desfazer
                        </Button>
                        <Button appearance="primary" disabled={!dirty} isLoading={save.isPending} onClick={() => void persist()}>
                            Salvar
                        </Button>
                    </div>
                </div>
            )}
            <PlanFormModal
                plan={editing?.plan ?? null}
                isNew={editing?.isNew ?? false}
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
