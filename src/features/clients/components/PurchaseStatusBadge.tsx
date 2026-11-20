"use client"

import { formatDistanceToNowStrict } from "date-fns"
import { ptBR } from "date-fns/locale"
import { StatusPill } from "@/components/crm/status-pill"
import { PURCHASE_STATUS_LABELS, purchaseWindowText, type PurchaseStatus } from "../constants"
import type { ClientPurchaseStatusDto } from "../types"

export const PURCHASE_STATUS_TONE: Record<PurchaseStatus, string> = {
    ativo: "text-success",
    em_risco: "text-warning",
    inativo: "text-danger",
    sem_compra: "text-muted-foreground",
}

const BADGE: Record<PurchaseStatus, string> = {
    ativo: "border-transparent bg-success",
    em_risco: "border-transparent bg-warning",
    inativo: "border-transparent bg-danger",
    sem_compra: "border-default bg-neutral",
}

/** "Em risco: última compra há 8 meses · regra da filial Cascavel: ativo até 3 meses, inativo depois de 6 meses." */
export function purchaseStatusHint(situacao: ClientPurchaseStatusDto, ultimaCompraEm: string | null): string {
    const compra = ultimaCompraEm ? `última compra ${formatDistanceToNowStrict(new Date(ultimaCompraEm), { locale: ptBR, addSuffix: true })}` : "nenhuma compra registrada"
    const regra = situacao.filial ? `regra da filial ${situacao.filial}` : "regra da empresa"
    return `${PURCHASE_STATUS_LABELS[situacao.status]}: ${compra} · ${regra}: ${purchaseWindowText(situacao)}.`
}

/** Selo da situação de compra na ficha; a dica explica a última compra e a regra que valeu. */
export function PurchaseStatusBadge({ situacao, ultimaCompraEm }: { situacao: ClientPurchaseStatusDto; ultimaCompraEm: string | null }) {
    const hint = purchaseStatusHint(situacao, ultimaCompraEm)
    return (
        <StatusPill badgeClassName={BADGE[situacao.status]} toneClassName={PURCHASE_STATUS_TONE[situacao.status]} hint={hint}>
            {PURCHASE_STATUS_LABELS[situacao.status]}
        </StatusPill>
    )
}
