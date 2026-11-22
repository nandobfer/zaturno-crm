"use client"

import { IconButton } from "@/components/zaturno/button"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Switch } from "@/components/zaturno/switch"
import type { DragHandleProps } from "@/components/crm/sortable-list"
import { PLAN_DEFAULT_LOCKED_MESSAGE } from "@/features/plans/constants"
import { formatMonthlyPrice, formatPlanPriceShort, isFreePlan } from "@/features/plans/utils/format-price"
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

function priceSummary(plan: PlanDto): string {
    if (isFreePlan(plan)) return "Grátis"
    return `${formatMonthlyPrice(plan)} · ${formatPlanPriceShort(plan.precoAnualTotal)}/ano`
}

/** Linha de um plano: nome, preços, selos e, com edição, ativo/inativo, editar e excluir. O padrão não sai nem desativa. */
export function PlanRow({ plan, drag, canEdit, canRemove, onToggle, onEdit, onRemove }: PlanRowProps) {
    const locked = plan.padrao
    return (
        <div className="flex items-center gap-150 rounded-100 border border-default bg-surface p-150">
            {drag?.handle}
            <div className="flex min-w-0 flex-1 flex-col gap-025">
                <span className="flex flex-wrap items-center gap-100 text-body font-medium text-default">
                    <span className="truncate">{plan.nome}</span>
                    {plan.padrao && <Lozenge appearance="information">Plano padrão</Lozenge>}
                    {plan.destaque && <Lozenge appearance="discovery">Mais escolhido</Lozenge>}
                    {!plan.ativo && <Lozenge>Inativo</Lozenge>}
                </span>
                <span className="text-body-small text-subtle">
                    {priceSummary(plan)} · {plan.beneficios.length} {plan.beneficios.length === 1 ? "benefício" : "benefícios"}
                </span>
            </div>
            {canEdit && (
                <div className="flex shrink-0 items-center gap-100">
                    <Switch
                        label={locked ? PLAN_DEFAULT_LOCKED_MESSAGE : `Plano ${plan.nome} ativo`}
                        isLabelHidden
                        checked={plan.ativo}
                        disabled={locked}
                        onCheckedChange={onToggle}
                    />
                    <IconButton icon="pencil" label={`Editar o plano ${plan.nome}`} appearance="subtle" size="sm" onClick={onEdit} />
                    <IconButton
                        icon="trash-2"
                        label={locked ? PLAN_DEFAULT_LOCKED_MESSAGE : canRemove ? `Excluir o plano ${plan.nome}` : "Mantenha ao menos um plano"}
                        appearance="subtle"
                        size="sm"
                        disabled={!canRemove || locked}
                        onClick={onRemove}
                    />
                </div>
            )}
        </div>
    )
}
