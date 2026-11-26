"use client"

import { useCallback, useState } from "react"
import { toast } from "sonner"
import { apiErrorCode } from "@/lib/api"
import { DEFAULT_FUNNEL_BOARD } from "../board"
import { useFunnelBoard } from "./useFunnelBoard"
import type { PendingConversion } from "../components/ConvertRequirementFlow"
import type { FunnelDto, LeadCardDto } from "../types"
import type { DropTarget } from "../utils/drop-target"
import { moveRequirement } from "../utils/move-requirement"
import { useMoveLead } from "./useFunnelMutations"
import { useJustifiedMove } from "./useJustifiedMove"
import { useQuoteMoveGuard, type QuoteMoveExtra } from "./useQuoteMoveGuard"

interface GuardedMoveOptions {
    canQuote: boolean
    canLink: boolean
    /** Coluna de "Mover" da desqualificação do Agente Garimpeiro (ZC-50): o lead garimpado não entra nela sem motivo. */
    disqualifyColumn?: string | null
    onDisqualifyRequired?: (card: LeadCardDto) => void
}

/**
 * Arrastar entre colunas: move na hora (otimista) ou, se a coluna destino tem requisito
 * (Convertido exige cotação aberta), guarda o movimento e abre o formulário do requisito.
 * Se o servidor ainda recusar por falta de cotação (corrida), a reversão acontece e o formulário abre.
 * Movimento fora da categorização automática abre antes o modal de justificativa (`justification`).
 * Converter pede a cotação aceita e voltar para Prospecção/Lead confirma o cancelamento das
 * cotações abertas (`quoteGuard`).
 */
export function useGuardedMove(board: FunnelDto | undefined, { canQuote, canLink, disqualifyColumn = null, onDisqualifyRequired }: GuardedMoveOptions) {
    const move = useMoveLead()
    const funnelBoard = useFunnelBoard().board ?? DEFAULT_FUNNEL_BOARD
    const quoteGuard = useQuoteMoveGuard(funnelBoard)
    // Corrida (o servidor pediu a confirmação das cotações): confirma e repete com a mesma justificativa.
    const justification = useJustifiedMove(move, undefined, (error, item) =>
        quoteGuard.handleError(error, { ...item.card, temCotacaoAberta: true }, item.target, (extra) =>
            move.mutate({ leadId: item.card.id, ...item.target, ...extra, caminho: item.caminho, ...(item.justificativa ? { justificativa: item.justificativa } : {}) }),
        ),
    )
    const [converting, setConverting] = useState<PendingConversion | null>(null)

    const openRequirement = useCallback(
        (conversion: PendingConversion) => {
            const requirement = moveRequirement(conversion.card, conversion.target.etapa) ?? (conversion.card.clientId ? "cotacao" : "vincular")
            if (requirement === "vincular" && (!canLink || !conversion.card.contactId)) {
                toast.error("Para converter, vincule o contato a um cliente e crie uma cotação.")
                return
            }
            if (!canQuote) {
                toast.error("Convertido exige uma cotação aberta, e você não tem permissão para criar cotações.")
                return
            }
            setConverting(conversion)
        },
        [canLink, canQuote],
    )

    /** Converter: escolhe a cotação aceita (TEL-007) e move; sem cotação, abre o requisito. */
    const convert = useCallback(
        (card: LeadCardDto, target: DropTarget) => {
            const send = (extra: QuoteMoveExtra) =>
                move.mutate(
                    { leadId: card.id, ...target, ...extra, caminho: "arrastar" },
                    {
                        onError: (error) => {
                            if (apiErrorCode(error) === "QUOTE_REQUIRED") openRequirement({ card, target })
                            else quoteGuard.handleError(error, card, target, send)
                        },
                    },
                )
            quoteGuard.guard(card, target, send)
        },
        [move, openRequirement, quoteGuard],
    )

    const requestMove = useCallback(
        (leadId: string, target: DropTarget) => {
            const card = board ? Object.values(board.colunas).flatMap((column) => column.cards).find((item) => item.id === leadId) : undefined
            if (card && onDisqualifyRequired && disqualifyColumn === target.etapa && card.etapa !== target.etapa && card.garimpagem && !card.garimpagem.desqualificacao) return onDisqualifyRequired(card)
            if (card && moveRequirement(card, target.etapa)) return openRequirement({ card, target })
            if (card && target.etapa === "convertido") return convert(card, target)
            // Voltar para uma coluna que cancela cotações, com cotações abertas, confirma o cancelamento antes da justificativa.
            if (card) return quoteGuard.guard(card, target, (extra) => justification.request(card, { ...target, ...extra }, "arrastar"))
            move.mutate({ leadId, ...target, caminho: "arrastar" })
        },
        [board, convert, disqualifyColumn, justification, move, onDisqualifyRequired, openRequirement, quoteGuard],
    )

    /** Requisito cumprido (cotação criada): segue para a escolha da cotação aceita. */
    const complete = useCallback(
        (leadId: string, target: DropTarget) => {
            const card = converting?.card
            setConverting(null)
            if (card) convert({ ...card, id: leadId, temCotacaoAberta: true }, target)
            else move.mutate({ leadId, ...target, caminho: "arrastar" })
        },
        [convert, converting, move],
    )

    return { move, justification, quoteGuard, requestMove, converting, cancel: useCallback(() => setConverting(null), []), complete }
}
