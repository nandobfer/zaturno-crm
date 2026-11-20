"use client"

import { useState } from "react"
import { FileText } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { ExpandableList } from "@/components/crm/expandable-list"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { LeadCardDto, QuoteDto } from "@/features/funnel/types"
import { quotePdfUrl, useCancelQuote, useOpenQuoteSendPdf, useQuoteCredit, useQuotes, useSendQuote } from "@/features/funnel/hooks/useQuotes"
import { QuoteCard } from "@/features/funnel/components/quotes/QuoteCard"
import { QuoteEditor } from "@/features/funnel/components/quotes/QuoteEditor"
import { QuoteRepriceDialog } from "@/features/funnel/components/quotes/QuoteRepriceDialog"
import { SendQuoteDialog } from "@/features/funnel/components/quotes/SendQuoteDialog"
import { quoteLabel } from "@/features/funnel/utils/quote-code"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Faixas da seção (D5): 1 cotação recolhida; "Ver mais" até 3; acima, rolagem interna. */
const COLLAPSED = 1
const MAX = 3

interface QuotesSectionProps {
    lead: LeadCardDto | null
    /** "Gerar proposta" do cartão: abre o assistente com a cotação escolhida (sem ele, a ação não aparece). */
    onPropose?: (quoteId: string) => void
}

/**
 * Cotações do lead na ficha (TEL-001): nova, editar, cancelar (com confirmação), enviar direto ao
 * cliente, baixar o PDF, gerar proposta e atualizar os preços de ofertas encerradas. Lead perdido:
 * só leitura (RN-052).
 */
export function QuotesSection({ lead, onPropose }: QuotesSectionProps) {
    const { can } = usePermissions()
    const slug = useCompanySlug()
    const visible = Boolean(lead && can("quotes.view"))
    const quotes = useQuotes(visible ? lead!.id : null)
    const hasOpen = Boolean(quotes.data?.some((quote) => quote.status === "aberta"))
    const credit = useQuoteCredit(visible ? lead!.id : null, undefined, hasOpen)
    const cancel = useCancelQuote(lead?.id ?? "")
    const resend = useSendQuote(lead?.id ?? "")
    const sendPdf = useOpenQuoteSendPdf(lead?.id ?? "")
    const [editing, setEditing] = useState<QuoteDto | null | undefined>(undefined)
    const [cancelling, setCancelling] = useState<QuoteDto | null>(null)
    const [sending, setSending] = useState<QuoteDto | null>(null)
    const [repricing, setRepricing] = useState<string | null>(null)
    if (!lead || !visible) return null
    const readOnly = lead.etapa === "perdido"
    const permissions = { edit: can("quotes.edit"), propose: Boolean(onPropose) && can("proposals.create"), send: can("quotes.send") }
    const canCreate = permissions.edit && ["prospeccao", "lead", "venda_quente"].includes(lead.etapa)

    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="cotacoes-title">
            <div className="flex items-center justify-between">
                <h2 id="cotacoes-title" className="flex items-center gap-2 text-sm font-semibold">
                    <FileText className="h-4 w-4 text-primary" aria-hidden /> Cotações
                </h2>
                {canCreate && lead.clientId && (
                    <Button size="sm" iconBefore="plus" onClick={() => setEditing(null)}>
                        Nova cotação
                    </Button>
                )}
            </div>
            {!lead.clientId ? (
                <p className="text-xs text-muted-foreground">Vincule um cliente a este lead para criar cotações.</p>
            ) : quotes.isLoading ? (
                <Skeleton shape="rect" height="4rem" />
            ) : quotes.isError ? (
                <ErrorState title="Não foi possível carregar as cotações." onRetry={() => void quotes.refetch()} />
            ) : !quotes.data?.length ? (
                <EmptyState
                    icon={FileText}
                    className="py-6"
                    title="Nenhuma cotação."
                    description="A primeira cotação move o lead para Venda quente."
                    actionLabel={canCreate ? "Nova cotação" : undefined}
                    onAction={canCreate ? () => setEditing(null) : undefined}
                />
            ) : (
                <ExpandableList
                    items={quotes.data}
                    getKey={(quote) => quote.id}
                    collapsed={COLLAPSED}
                    max={MAX}
                    label="Cotações do lead"
                    renderItem={(quote) => (
                        <QuoteCard
                            quote={quote}
                            credit={credit.data?.alertas[quote.id]}
                            can={permissions}
                            readOnly={readOnly}
                            handlers={{
                                onEdit: () => setEditing(quote),
                                onCancel: () => setCancelling(quote),
                                onPropose: () => onPropose?.(quote.id),
                                onSend: () => setSending(quote),
                                onReprice: () => setRepricing(quote.id),
                                onOpenSendPdf: (send) => sendPdf.open(quote.id, send.id),
                                onResend: (send) => resend.mutate({ quoteId: quote.id, sendId: send.id, input: {}, contatoNome: send.contatoNome }),
                                downloadUrl: quotePdfUrl(slug, lead.id, quote.id),
                            }}
                        />
                    )}
                />
            )}
            {lead.clientId && <QuoteEditor open={editing !== undefined} onOpenChange={(open) => !open && setEditing(undefined)} leadId={lead.id} clientId={lead.clientId} quote={editing ?? null} />}
            <SendQuoteDialog
                leadId={lead.id}
                quote={sending}
                onClose={() => setSending(null)}
                onReprice={(quoteId) => {
                    setSending(null)
                    setRepricing(quoteId)
                }}
                onEditQuote={(quote) => {
                    setSending(null)
                    setEditing(quote)
                }}
            />
            <QuoteRepriceDialog leadId={lead.id} quoteId={repricing} onClose={() => setRepricing(null)} />
            <ConfirmDialog
                open={Boolean(cancelling)}
                onOpenChange={(open) => !open && setCancelling(null)}
                title={cancelling ? `Cancelar a cotação ${quoteLabel(cancelling)} (${brl(cancelling.total)})?` : ""}
                description={
                    cancelling && cancelling.propostas > 0
                        ? cancelling.propostas === 1
                            ? "1 proposta ligada também será cancelada e não poderá mais ser enviada."
                            : `${cancelling.propostas} propostas ligadas também serão canceladas e não poderão mais ser enviadas.`
                        : "A cotação deixa de valer para a conversão do lead."
                }
                confirmLabel="Cancelar cotação"
                onConfirm={() => {
                    if (!cancelling) return
                    const id = cancelling.id
                    setCancelling(null)
                    cancel.mutate(id)
                }}
            />
        </section>
    )
}
