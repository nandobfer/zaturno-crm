"use client"

import type { PlanosClientOptions } from "@nandobfer/integracoes/planos/react"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import { plansUpdateSchema, type PlanThresholds } from "@/features/plans/schemas"
import type { PlanDto } from "@/features/plans/types"
import { emptyPlan, planSummary } from "@/features/plans/utils/plan-list"
import { PlanFormModal } from "./PlanFormModal"
import { PlansProductsStatus } from "./PlansProductsStatus"
import { PlanThresholdsField } from "./PlanThresholdsField"
import { SubscribeButtonTextField } from "./SubscribeButtonTextField"

/**
 * Peças do Zaturno no card do módulo `/planos` da biblioteca (ZC-76): o formulário de um plano (benefícios e features de
 * limite), o resumo da linha (preços e benefícios), os extras da lista (limiares de alerta e texto do botão de
 * assinatura), os produtos no gateway e o aviso de alterações não salvas do CRM.
 */

function PlansExtras({ value, onChange, disabled }: { value: Record<string, unknown>; onChange: (value: Record<string, unknown>) => void; disabled: boolean }) {
    return (
        <>
            <PlanThresholdsField value={value.limiares as PlanThresholds} onChange={(limiares) => onChange({ ...value, limiares })} disabled={disabled} />
            <SubscribeButtonTextField value={String(value.textoBotaoAssinatura ?? "")} onChange={(textoBotaoAssinatura) => onChange({ ...value, textoBotaoAssinatura })} disabled={disabled} />
        </>
    )
}

function PlansUnsavedGuard({ dirty, enabled, onDiscard, onSave }: { dirty: boolean; enabled: boolean; onDiscard: () => void; onSave: () => Promise<boolean> }) {
    const leave = useUnsavedChangesGuard({ dirty, enabled, onDiscard, onSave })
    return <UnsavedChangesDialog {...leave.dialog} />
}

export const PLANOS_CLIENT_OPTIONS: PlanosClientOptions<PlanDto> = {
    updateSchema: plansUpdateSchema,
    emptyPlan,
    summary: planSummary,
    PlanForm: PlanFormModal,
    Extras: PlansExtras,
    Footer: PlansProductsStatus,
    UnsavedGuard: PlansUnsavedGuard,
    texts: {
        title: "Planos da página inicial",
        description: "Preço, período e benefícios de cada plano. Só os ativos aparecem, nesta ordem.",
        emptyDescription: "Sem planos ativos, a seção Planos não aparece na página inicial.",
        reorderTooltip: "Arraste para mudar a ordem na página inicial",
    },
}
