"use client"

import { RevalidationDialog } from "@/features/proposals/components/RevalidationDialog"
import { useQuoteRepricePreview, useRepriceQuote } from "../../hooks/useQuotes"

interface QuoteRepriceDialogProps {
    leadId: string
    /** Cotação a atualizar; `null` fecha. */
    quoteId: string | null
    onClose: () => void
}

/**
 * "Atualizar preços" (D3): mostra o antes e depois dos itens com oferta encerrada (outra oferta
 * vigente ou o preço de tabela) e só grava com a confirmação.
 */
export function QuoteRepriceDialog({ leadId, quoteId, onClose }: QuoteRepriceDialogProps) {
    const preview = useQuoteRepricePreview(leadId, quoteId)
    const reprice = useRepriceQuote(leadId)
    const data = quoteId ? (preview.data ?? null) : null
    return (
        <RevalidationDialog
            revalidation={data}
            semPreco={data?.semPreco}
            pending={reprice.isPending}
            title="Atualizar os preços das ofertas encerradas"
            description="Estes itens passam ao preço vigente (outra oferta ou o preço de tabela). Propostas já geradas ficam desatualizadas."
            confirmLabel="Atualizar preços"
            pendingLabel="Atualizando os preços…"
            onCancel={onClose}
            onConfirm={() => {
                if (quoteId) reprice.mutate(quoteId, { onSuccess: onClose })
            }}
        />
    )
}
