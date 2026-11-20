"use client"

import { useCallback, useState } from "react"
import { motion } from "framer-motion"
import { Loader2, Send } from "lucide-react"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { SendProposalForm } from "@/features/proposals/components/send/SendProposalForm"
import { useProposalSendOptions } from "@/features/proposals/hooks/useProposalSendOptions"
import { EMPTY_SEND_DRAFT, toSendInput, type ProposalSendDraft } from "@/features/proposals/utils/send-draft"
import { QUOTE_OFFER_CODES, useSendQuote } from "../../hooks/useQuotes"
import type { QuoteDto } from "../../types"
import { quoteCaption, quoteFileName, quoteLabel } from "../../utils/quote-code"
import { OfferWindowAlert, quoteMaxDays } from "./OfferWindowAlert"

interface SendQuoteDialogProps {
    leadId: string
    /** Cotação a enviar; `null` fecha. */
    quote: QuoteDto | null
    onClose: () => void
    onReprice: (quoteId: string) => void
    onEditQuote: (quote: QuoteDto) => void
}

const OBSERVACAO_MAX = 500

/**
 * Envio direto da cotação (RN-045 a RN-051): contato, mensagem (janela aberta) ou modelo com
 * documento (janela fechada), prazo opcional de 1 a 30 dias — nunca além do fim das ofertas
 * (MSG-055) — e observação. Oferta encerrada bloqueia, com as saídas (D3).
 */
export function SendQuoteDialog({ leadId, quote, onClose, onReprice, onEditQuote }: SendQuoteDialogProps) {
    const [last, setLast] = useState<QuoteDto | null>(quote)
    if (quote && quote !== last) setLast(quote)
    const { isVisible, panelProps } = useDialogPresence(quote !== null)
    if (!isVisible || !last) return null
    return (
        <Dialog open={isVisible} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    <SendBody key={last.id} leadId={leadId} quote={last} open={quote !== null} onClose={onClose} onReprice={onReprice} onEditQuote={onEditQuote} />
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}

function SendBody({ leadId, quote, open, onClose, onReprice, onEditQuote }: Omit<SendQuoteDialogProps, "quote"> & { quote: QuoteDto; open: boolean }) {
    const codigo = quoteLabel(quote)
    const [draft, setDraft] = useState<ProposalSendDraft>(EMPTY_SEND_DRAFT)
    const [prazo, setPrazo] = useState("")
    const [observacao, setObservacao] = useState("")
    const [serverMessage, setServerMessage] = useState<string | null>(null)
    const onDraft = useCallback((next: ProposalSendDraft) => setDraft(next), [])
    const captionFor = useCallback((name: string) => quoteCaption(name, codigo, quote.itens.length, quote.total), [codigo, quote.itens.length, quote.total])
    const send = useProposalSendOptions(leadId, open, draft, onDraft, captionFor)
    const mutation = useSendQuote(leadId)

    const prazoDias = prazo.trim() ? Number(prazo) : null
    const maxDias = Math.min(30, quoteMaxDays(quote) ?? 30)
    const prazoInvalido = prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 1 || prazoDias > 30)
    const prazoAcima = prazoDias !== null && !prazoInvalido && prazoDias > maxDias
    const blocked = quote.ofertasEncerradas > 0 || prazoAcima

    const submit = () => {
        if (!send.recipient || blocked || prazoInvalido) return
        setServerMessage(null)
        mutation.mutate(
            { quoteId: quote.id, input: { ...toSendInput(draft, send.recipient, send.template), prazoDias, observacao: observacao.trim() || undefined }, contatoNome: send.recipient.nome },
            {
                onSuccess: onClose,
                onError: (error) => QUOTE_OFFER_CODES.has(apiErrorCode(error) ?? "") && setServerMessage(apiErrorMessage(error, "")),
            },
        )
    }

    return (
        <>
            <DialogHeader className="border-b px-6 py-4">
                <DialogTitle>Enviar cotação {codigo}</DialogTitle>
                <DialogDescription>O cliente recebe o PDF com os valores atuais. Enviar não muda o funil nem as propostas.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                <OfferWindowAlert
                    quote={quote}
                    dias={prazoDias}
                    documento="cotação"
                    serverMessage={serverMessage}
                    onReprice={() => onReprice(quote.id)}
                    onEditQuote={() => onEditQuote(quote)}
                    onAdjustDays={(dias) => setPrazo(String(Math.min(30, dias)))}
                />
                <div className={FORM_GRID}>
                    <div className="space-y-1.5">
                        <Label htmlFor="cotacao-prazo">Prazo (dias, opcional)</Label>
                        <Input id="cotacao-prazo" type="number" min={1} max={maxDias} value={prazo} onChange={(event) => setPrazo(event.target.value)} aria-invalid={prazoInvalido || prazoAcima} />
                        {prazoInvalido ? (
                            <p className="text-xs text-destructive">Use de 1 a 30 dias.</p>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                {quote.ofertaValidaAte ? `Até ${maxDias} ${maxDias === 1 ? "dia" : "dias"}, pelo fim das ofertas.` : "Sem prazo, o PDF não mostra validade."}
                            </p>
                        )}
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="cotacao-observacao">Observação (opcional)</Label>
                        <Textarea id="cotacao-observacao" rows={2} maxLength={OBSERVACAO_MAX} value={observacao} onChange={(event) => setObservacao(event.target.value)} />
                        <p className="text-right text-xs text-muted-foreground">
                            {observacao.length}/{OBSERVACAO_MAX}
                        </p>
                    </div>
                </div>
                <SendProposalForm send={send} draft={draft} onDraft={onDraft} fileName={quoteFileName(codigo)} />
            </div>
            <DialogFooter className="items-center gap-2 border-t px-6 py-4">
                {send.problem && <p className="mr-auto text-xs text-muted-foreground">{send.problem.replace("a proposta", "a cotação")}</p>}
                <Button variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button disabled={Boolean(send.problem) || blocked || prazoInvalido || mutation.isPending} onClick={submit}>
                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                    Enviar cotação
                </Button>
            </DialogFooter>
        </>
    )
}
