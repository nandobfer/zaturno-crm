"use client"

import { StatusPill } from "@/components/crm/status-pill"
import { IMPORTANCE_HINT, IMPORTANCE_LABELS, type ImportanceLevel } from "../constants"
import type { ClientImportanceDto } from "../types"
import { revenueText } from "../utils/importance"

export const IMPORTANCE_TONE: Record<ImportanceLevel, string> = {
    alta: "text-accent-purple",
    media: "text-accent-blue",
    baixa: "text-accent-gray",
    sem_compra: "text-muted-foreground",
}

const BADGE: Record<ImportanceLevel, string> = {
    alta: "border-transparent bg-accent-purple-subtler",
    media: "border-transparent bg-accent-blue-subtler",
    baixa: "border-transparent bg-accent-gray-subtler",
    sem_compra: "border-default bg-neutral",
}

/** Selo da Importância do cliente (issue #87): "Importância alta"; a dica explica a regra e o faturamento. */
export function ImportanceBadge({ importancia }: { importancia: ClientImportanceDto }) {
    const hint = `${IMPORTANCE_HINT} ${revenueText(importancia.faturamento12m)}.`
    return (
        <StatusPill badgeClassName={BADGE[importancia.nivel]} toneClassName={IMPORTANCE_TONE[importancia.nivel]} hint={hint}>
            {importancia.nivel === "sem_compra" ? "Sem compra em 12 meses" : `Importância ${IMPORTANCE_LABELS[importancia.nivel].toLowerCase()}`}
        </StatusPill>
    )
}

/** Linha abaixo da última compra: "R$ 12.345,67 em 12 meses" ou "Sem faturamento em 12 meses". */
export function RevenueLine({ faturamento12m, className }: { faturamento12m: number; className?: string }) {
    return <span className={className ?? (faturamento12m > 0 ? "text-xs" : "text-xs text-muted-foreground")}>{revenueText(faturamento12m)}</span>
}
