"use client"

import { useCallback, useState } from "react"
import { apiErrorCode } from "@/lib/api"
import type { LeadStage } from "../constants"
import { DEFAULT_FUNNEL_BOARD, SALE_STAGE, cancelsQuotesOnMove, type FunnelBoardDto } from "../board"
import type { LeadCardDto } from "../types"
import type { MoveTarget } from "../utils/board-cache"

/** Confirmação que o movimento exige: escolher a cotação aceita ou cancelar as abertas ao voltar. */
export type QuoteMoveKind = "convert" | "back"

type GuardCard = Pick<LeadCardDto, "id" | "etapa" | "razaoSocial" | "temCotacaoAberta">
export type QuoteMoveExtra = Pick<MoveTarget, "cotacaoAceitaId" | "itensAceitos" | "cancelarCotacoes">
type Extra = QuoteMoveExtra

export interface PendingQuoteMove {
    kind: QuoteMoveKind
    card: GuardCard
    target: MoveTarget
    /** Cotação já escolhida (vinda de "Marcar como aceita"): a escolha fica travada nela. */
    lockedQuoteId: string | null
    proceed: (extra: Extra) => void
    onCancel?: () => void
}

/** Qual confirmação o movimento pede (sem cotação aberta, nenhuma). */
export function quoteMoveKind(card: Pick<LeadCardDto, "etapa" | "temCotacaoAberta">, to: LeadStage, board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD): QuoteMoveKind | null {
    if (!card.temCotacaoAberta || card.etapa === to) return null
    if (to === SALE_STAGE) return "convert"
    if (cancelsQuotesOnMove(board, card.etapa, to)) return "back"
    return null
}

/**
 * Regras das cotações no movimento do lead, antes de mover (nada otimista é aplicado enquanto o
 * diálogo está aberto):
 * - Converter: o vendedor escolhe a cotação aceita (TEL-007); as demais são canceladas.
 * - Voltar para uma coluna que "cancela cotações abertas ao voltar para cá" (de fábrica, Prospecção e
 *   Lead), com cotações abertas: confirma o cancelamento (MSG-020).
 * Se o servidor ainda pedir a confirmação (corrida com outra pessoa), o diálogo abre do mesmo jeito.
 */
export function useQuoteMoveGuard(board: FunnelBoardDto = DEFAULT_FUNNEL_BOARD) {
    const [pending, setPending] = useState<PendingQuoteMove | null>(null)

    const guard = useCallback((card: GuardCard, target: MoveTarget, proceed: (extra: Extra) => void, options: { lockedQuoteId?: string | null; onCancel?: () => void } = {}) => {
        const kind = options.lockedQuoteId ? "convert" : quoteMoveKind(card, target.etapa, board)
        if (!kind) return proceed({})
        setPending({ kind, card, target, lockedQuoteId: options.lockedQuoteId ?? null, proceed, onCancel: options.onCancel })
    }, [board])

    /** Resposta do servidor que pede a confirmação: abre o diálogo. Devolve `true` se tratou. */
    const handleError = useCallback((error: unknown, card: GuardCard, target: MoveTarget, proceed: (extra: Extra) => void) => {
        const code = apiErrorCode(error)
        const kind: QuoteMoveKind | null = code === "QUOTE_CHOICE_REQUIRED" || code === "QUOTE_ITEMS_CHOICE_REQUIRED" ? "convert" : code === "OPEN_QUOTES_WILL_BE_CANCELLED" ? "back" : null
        if (!kind) return false
        setPending({ kind, card, target, lockedQuoteId: null, proceed })
        return true
    }, [])

    const confirm = useCallback(
        (extra: Extra) => {
            if (!pending) return
            setPending(null)
            pending.proceed(extra)
        },
        [pending],
    )

    const cancel = useCallback(() => {
        pending?.onCancel?.()
        setPending(null)
    }, [pending])

    return { guard, handleError, pending, confirm, cancel }
}

export type QuoteMoveGuard = ReturnType<typeof useQuoteMoveGuard>
