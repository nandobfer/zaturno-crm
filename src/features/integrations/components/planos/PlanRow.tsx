"use client"

import { IconButton } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Switch } from "@/components/zaturno/switch"
import type { DragHandleProps } from "@/components/crm/sortable-list"
import { formatPlanPrice, planPeriodSuffix } from "@/features/plans/utils/format-price"
import type { PlanDto } from "@/features/plans/types"

interface PlanRowProps {
    plan: PlanDto
    drag?: DragHandleProps
    canEdit: boolean
    canRemove: boolean
    onToggle: (ativo: boolean) => void
    onEdit: () => void
    onRemove: () => void
}

/** Linha de um plano: nome, preço, selos e, com edição, ativo/inativo, editar e excluir. */
export function PlanRow({ plan, drag, canEdit, canRemove, onToggle, onEdit, onRemove }: PlanRowProps) {
    return (
        <div className="flex items-center gap-150 rounded-100 border border-default bg-surface p-150">
            {drag?.handle}
            <div className="flex min-w-0 flex-1 flex-col gap-025">
                <span className="flex flex-wrap items-center gap-100 text-body font-medium text-default">
                    <span className="truncate">{plan.nome}</span>
                    {plan.destaque && <Lozenge appearance="discovery">Mais escolhido</Lozenge>}
                    {!plan.ativo && <Lozenge>Inativo</Lozenge>}
                </span>
                <span className="text-body-small text-subtle">
                    {formatPlanPrice(plan.preco)}
                    {planPeriodSuffix(plan.periodo)} · {plan.beneficios.length} {plan.beneficios.length === 1 ? "benefício" : "benefícios"}
                </span>
            </div>
            {canEdit && (
                <div className="flex shrink-0 items-center gap-100">
                    <Switch label={`Plano ${plan.nome} ativo`} isLabelHidden checked={plan.ativo} onCheckedChange={onToggle} />
                    <IconButton icon="pencil" label={`Editar o plano ${plan.nome}`} appearance="subtle" size="sm" onClick={onEdit} />
                    <IconButton
                        icon="trash-2"
                        label={canRemove ? `Excluir o plano ${plan.nome}` : "Mantenha ao menos um plano"}
                        appearance="subtle"
                        size="sm"
                        disabled={!canRemove}
                        onClick={onRemove}
                    />
                </div>
            )}
        </div>
    )
}
