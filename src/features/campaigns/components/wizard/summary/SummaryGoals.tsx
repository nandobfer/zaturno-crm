"use client"

import { Skeleton } from "@/components/zaturno/skeleton"
import { formatGoalValue } from "@/features/goal-types/constants"
import { useGoalTypes } from "@/features/goal-types/hooks/useGoalTypes"
import type { CampaignInput } from "../../../schemas"
import { SummaryRow } from "./SummaryParts"

/** Metas escolhidas com o valor formatado pelo tipo (R$, %, número). */
export function SummaryGoals({ metas }: { metas: CampaignInput["metas"] }) {
    const types = useGoalTypes((metas ?? []).length > 0)
    const list = metas ?? []
    if (!list.length) return <p className="text-sm text-muted-foreground">Nenhuma meta definida.</p>
    if (types.isLoading) return <Skeleton shape="rect" className="h-16" />
    const byId = new Map((types.data ?? []).map((type) => [type.id, type]))
    return (
        <dl>
            {list.map((meta) => {
                const type = byId.get(meta.goalTypeId)
                return (
                    <SummaryRow key={meta.goalTypeId} label={type?.nome ?? "Meta"}>
                        <span className="font-mono font-semibold tabular-nums">{type ? formatGoalValue(meta.valor, type.tipoValor) : meta.valor.toLocaleString("pt-BR")}</span>
                    </SummaryRow>
                )
            })}
        </dl>
    )
}

/** Regras da campanha (texto livre, com as quebras de linha). */
export function SummaryRules({ regras }: { regras: string | undefined }) {
    if (!regras?.trim()) return <p className="text-sm text-muted-foreground">Nenhuma regra registrada.</p>
    return <p className="whitespace-pre-line text-sm leading-relaxed" data-testid="summary-rules">{regras}</p>
}
