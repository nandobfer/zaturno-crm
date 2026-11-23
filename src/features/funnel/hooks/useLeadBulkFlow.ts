"use client"

import { useState } from "react"
import type { LeadSelectionBody } from "../schemas"
import type { BulkResultDto } from "../types"
import type { FunnelBoardDto } from "../board"
import type { BulkMoveChoice } from "../components/list/BulkMoveDialog"
import { cancelsQuotes } from "../components/list/BulkMoveDialog"
import type { BulkActionKind } from "../components/list/BulkResultDialog"
import { useBulkLeadAction, useBulkPreview } from "./useFunnelBulk"

type Dialog = { kind: "mover" } | { kind: "perder" } | { kind: "atribuir"; responsavelId: string; nome: string | null } | null

/**
 * Fluxo de uma ação em lote da visão Lista: escolher → confirmar com a quantidade → aplicar →
 * resumo com "Ver motivos". `selection()` lê a seleção na hora (ids marcados ou o filtro).
 */
export function useLeadBulkFlow({ selection, board, onApplied }: { selection: () => LeadSelectionBody; board: FunnelBoardDto; onApplied: () => void }) {
    const [dialog, setDialog] = useState<Dialog>(null)
    const [comCotacaoAberta, setComCotacaoAberta] = useState<number | null>(null)
    const [result, setResult] = useState<{ kind: BulkActionKind; data: BulkResultDto } | null>(null)
    const preview = useBulkPreview()
    const bulk = useBulkLeadAction()

    const done = (kind: BulkActionKind) => (data: BulkResultDto) => {
        setDialog(null)
        setResult({ kind, data })
        onApplied()
    }

    return {
        dialog,
        comCotacaoAberta,
        result,
        pending: bulk.isPending,
        openMove() {
            setComCotacaoAberta(null)
            setDialog({ kind: "mover" })
            preview.mutate(selection(), { onSuccess: (data) => setComCotacaoAberta(data.comCotacaoAberta), onError: () => setComCotacaoAberta(0) })
        },
        openLost: () => setDialog({ kind: "perder" }),
        openAssign: (responsavelId: string, nome: string | null) => setDialog({ kind: "atribuir", responsavelId, nome }),
        cancel: () => !bulk.isPending && setDialog(null),
        confirmMove(choice: BulkMoveChoice) {
            bulk.mutate(
                { acao: "mover", selecao: selection(), etapa: choice.etapa, justificativa: choice.justificativa, cancelarCotacoes: cancelsQuotes(choice.etapa, board) },
                { onSuccess: done("mover") },
            )
        },
        confirmLost(motivoPerda: string) {
            bulk.mutate({ acao: "perder", selecao: selection(), motivoPerda }, { onSuccess: done("perder") })
        },
        confirmAssign() {
            if (dialog?.kind !== "atribuir") return
            bulk.mutate({ acao: "atribuir", selecao: selection(), responsavelId: dialog.responsavelId }, { onSuccess: done("atribuir") })
        },
        closeResult: () => setResult(null),
    }
}
