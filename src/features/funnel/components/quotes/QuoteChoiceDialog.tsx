"use client"

import { useState } from "react"
import { format } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion } from "framer-motion"
import { Trophy } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listContainer, listItem } from "@/components/motion/presets"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { QuoteDto } from "../../types"
import { useQuotes } from "../../hooks/useQuotes"
import { AcceptedItemsField } from "./AcceptedItemsField"

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

interface QuoteChoiceDialogProps {
    open: boolean
    leadId: string
    leadName: string
    /** Cotação já escolhida (de "Marcar como aceita"): só ela aparece marcada e travada. */
    lockedQuoteId: string | null
    onCancel: () => void
    onConfirm: ConfirmHandler
}

/** `itensAceitos`: itens que o cliente levou, só quando a cotação aceita tem mais de um item. */
type ConfirmHandler = (quoteId: string, itensAceitos: string[] | null) => void

/**
 * Conversão do lead com a escolha da cotação aceita (TEL-007, RN-009). Com uma só cotação aberta,
 * ela vem marcada e o vendedor só confirma. Cotação com mais de um item pede os itens que o cliente
 * levou (alternativas fora do valor convertido). As demais abertas são canceladas, com as propostas.
 */
export function QuoteChoiceDialog({ open, leadId, leadName, lockedQuoteId, onCancel, onConfirm }: QuoteChoiceDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const quotes = useQuotes(open ? leadId : null)
    if (!isVisible) return null
    const abertas = (quotes.data ?? []).filter((quote) => quote.status === "aberta")
    return (
        <Dialog open={isVisible} onOpenChange={(next) => !next && onCancel()}>
            <DialogContent className="max-w-lg rounded-2xl p-0">
                <motion.div {...panelProps} className="space-y-4 p-6">
                    <DialogHeader>
                        <DialogTitle>Converter {leadName}</DialogTitle>
                        <DialogDescription>Escolha a cotação que o cliente aceitou. O valor convertido será o total dos itens que ele levou.</DialogDescription>
                    </DialogHeader>
                    {quotes.isLoading ? (
                        <div className="space-y-2" aria-busy="true">
                            <Skeleton className="h-14 w-full" />
                            <Skeleton className="h-14 w-full" />
                        </div>
                    ) : quotes.isError ? (
                        <ErrorState title="Não foi possível carregar as cotações." onRetry={() => void quotes.refetch()} />
                    ) : (
                        <ChoiceForm key={abertas.map((quote) => quote.id).join("-")} abertas={abertas} lockedQuoteId={lockedQuoteId} onCancel={onCancel} onConfirm={onConfirm} />
                    )}
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}

function ChoiceForm({ abertas, lockedQuoteId, onCancel, onConfirm }: { abertas: QuoteDto[]; lockedQuoteId: string | null; onCancel: () => void; onConfirm: ConfirmHandler }) {
    const [chosen, setChosen] = useState<string>(lockedQuoteId ?? (abertas.length === 1 ? abertas[0]!.id : ""))
    const [recusados, setRecusados] = useState<ReadonlySet<string>>(new Set())
    const others = abertas.filter((quote) => quote.id !== chosen)
    const otherProposals = others.reduce((sum, quote) => sum + quote.propostas, 0)
    const chosenItens = abertas.find((quote) => quote.id === chosen)?.itens ?? []
    const comAlternativas = chosenItens.length > 1
    const aceitos = chosenItens.filter((item) => !recusados.has(item.id)).map((item) => item.id)
    const choose = (quoteId: string) => {
        setChosen(quoteId)
        setRecusados(new Set())
    }
    const toggle = (itemId: string, aceito: boolean) =>
        setRecusados((current) => {
            const next = new Set(current)
            if (aceito) next.delete(itemId)
            else next.add(itemId)
            return next
        })
    return (
        <>
            <RadioGroup value={chosen} onValueChange={choose} aria-label="Cotação aceita" disabled={Boolean(lockedQuoteId)}>
                <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
                    {abertas.map((quote) => (
                        <motion.li key={quote.id} variants={listItem}>
                            <Label htmlFor={`aceita-${quote.id}`} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                                <RadioGroupItem value={quote.id} id={`aceita-${quote.id}`} disabled={Boolean(lockedQuoteId) && quote.id !== lockedQuoteId} />
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-medium">Cotação de {format(new Date(quote.criadaEm), "dd/MM/yyyy", { locale: ptBR })}</span>
                                    <span className="block text-xs text-muted-foreground">
                                        {quote.itens.length === 1 ? "1 item" : `${quote.itens.length} itens`}
                                        {quote.propostas > 0 && ` · ${quote.propostas === 1 ? "1 proposta" : `${quote.propostas} propostas`}`}
                                    </span>
                                </span>
                                <strong className="font-mono text-sm">{brl(quote.total)}</strong>
                            </Label>
                        </motion.li>
                    ))}
                </motion.ul>
            </RadioGroup>
            {comAlternativas && <AcceptedItemsField key={chosen} itens={chosenItens} recusados={recusados} onToggle={toggle} />}
            {chosen && others.length > 0 && (
                <Alert variant="warning" className="py-2.5">
                    <AlertDescription className="text-xs">
                        {others.length === 1 ? "A outra cotação aberta será cancelada" : `As outras ${others.length} cotações abertas serão canceladas`}
                        {otherProposals > 0 ? `, com ${otherProposals === 1 ? "1 proposta ligada" : `${otherProposals} propostas ligadas`}.` : "."}
                    </AlertDescription>
                </Alert>
            )}
            <DialogFooter className="gap-2">
                <Button variant="outline" onClick={onCancel}>
                    Cancelar
                </Button>
                <Button disabled={!chosen || (comAlternativas && aceitos.length === 0)} onClick={() => onConfirm(chosen, comAlternativas ? aceitos : null)}>
                    <Trophy className="mr-2 h-4 w-4" aria-hidden /> Converter lead
                </Button>
            </DialogFooter>
        </>
    )
}
