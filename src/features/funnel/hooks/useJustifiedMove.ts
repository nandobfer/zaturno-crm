"use client"

import { useCallback, useState } from "react"
import { apiErrorCode } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { LeadCardDto } from "../types"
import type { MoveTarget } from "../utils/board-cache"
import { justificationRequired } from "../utils/move-justification"
import type { MoveLeadVariables, useMoveLead } from "./useFunnelMutations"

export interface PendingJustification {
    card: Pick<LeadCardDto, "id" | "etapa" | "razaoSocial">
    target: MoveTarget
    caminho: MoveLeadVariables["caminho"]
    /** Texto já informado (repetir o movimento depois de outra confirmação não pede de novo). */
    justificativa?: string
}

type MoveMutation = ReturnType<typeof useMoveLead>

/**
 * Movimento manual que foge da categorização automática: guarda o movimento e abre o modal de
 * justificativa ANTES de mover (nada otimista é aplicado). Confirmar move com o texto; cancelar
 * deixa o card onde estava. Quem tem `funnel.move_unjustified` move direto. Se o servidor ainda
 * exigir a justificativa (corrida: cotação cancelada, por exemplo), a reversão otimista acontece e
 * o modal abre.
 */
export function useJustifiedMove(move: MoveMutation, onMoved?: () => void, onMoveError?: (error: unknown, item: PendingJustification) => void) {
    const { can } = usePermissions()
    const exempt = can("funnel.move_unjustified")
    const [pending, setPending] = useState<PendingJustification | null>(null)

    const mutate = useCallback(
        (item: PendingJustification, justificativa?: string) =>
            move.mutate(
                { leadId: item.card.id, ...item.target, caminho: item.caminho, ...(justificativa ? { justificativa } : {}) },
                {
                    onSuccess: () => onMoved?.(),
                    onError: (error) => {
                        if (!justificativa && apiErrorCode(error) === "JUSTIFICATION_REQUIRED") setPending(item)
                        else onMoveError?.(error, { ...item, ...(justificativa ? { justificativa } : {}) })
                    },
                },
            ),
        [move, onMoved, onMoveError],
    )

    /** Move já ou abre o modal. `card` precisa de `respondeu` e `temCotacaoAberta` para decidir. */
    const request = useCallback(
        (card: Pick<LeadCardDto, "id" | "etapa" | "razaoSocial" | "respondeu" | "temCotacaoAberta">, target: MoveTarget, caminho: MoveLeadVariables["caminho"]) => {
            const item: PendingJustification = { card, target, caminho }
            const required = justificationRequired({ from: card.etapa, to: target.etapa, respondeu: card.respondeu, temCotacaoAberta: card.temCotacaoAberta })
            if (required && !exempt) return setPending(item)
            mutate(item)
        },
        [exempt, mutate],
    )

    const confirm = useCallback(
        (justificativa: string) => {
            if (!pending) return
            setPending(null)
            mutate(pending, justificativa)
        },
        [mutate, pending],
    )

    return { request, pending, cancel: useCallback(() => setPending(null), []), confirm }
}
