"use client"

import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useFunnelBoard } from "../../hooks/useFunnelBoard"
import type { QuoteMoveGuard } from "../../hooks/useQuoteMoveGuard"
import { useQuotes } from "../../hooks/useQuotes"
import { QuoteChoiceDialog } from "./QuoteChoiceDialog"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Diálogos das regras de cotação no movimento do lead (escolha da aceita e volta de etapa). */
export function QuoteMoveDialogs({ guard }: { guard: QuoteMoveGuard }) {
    const pending = guard.pending
    return (
        <>
            <QuoteChoiceDialog
                open={pending?.kind === "convert"}
                leadId={pending?.card.id ?? ""}
                leadName={pending?.card.razaoSocial ?? ""}
                lockedQuoteId={pending?.lockedQuoteId ?? null}
                onCancel={guard.cancel}
                onConfirm={(quoteId, itensAceitos) => guard.confirm({ cotacaoAceitaId: quoteId, itensAceitos })}
            />
            <BackStageConfirm guard={guard} />
        </>
    )
}

/** Voltar para Prospecção ou Lead cancela as cotações abertas, com as propostas ligadas (MSG-020). */
function BackStageConfirm({ guard }: { guard: QuoteMoveGuard }) {
    const pending = guard.pending?.kind === "back" ? guard.pending : null
    const quotes = useQuotes(pending?.card.id ?? null)
    const abertas = (quotes.data ?? []).filter((quote) => quote.status === "aberta")
    const count = abertas.length
    const proposals = abertas.reduce((sum, quote) => sum + quote.propostas, 0)
    const { labelOf } = useFunnelBoard()
    const destino = pending ? labelOf(pending.target.etapa) : ""
    const atual = pending ? labelOf(pending.card.etapa) : ""
    const noun = count === 0 ? "As cotações abertas serão canceladas" : count === 1 ? "1 cotação aberta será cancelada" : `${count} cotações abertas serão canceladas`
    return (
        <ConfirmDialog
            open={Boolean(pending)}
            onOpenChange={(open) => !open && guard.cancel()}
            title={`Mover ${pending?.card.razaoSocial ?? ""} para ${destino}?`}
            description={`${noun}, com as propostas ligadas${proposals > 0 ? ` (${proposals})` : ""}.`}
            items={abertas.map((quote) => `Cotação de ${format(new Date(quote.criadaEm), "dd/MM/yyyy", { locale: ptBR })} · ${brl(quote.total)}`)}
            confirmLabel="Mover e cancelar cotações"
            cancelLabel={`Manter em ${atual}`}
            variant="destructive"
            onConfirm={() => guard.confirm({ cancelarCotacoes: true })}
        />
    )
}
