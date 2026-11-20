"use client"

import { useMemo, useState } from "react"
import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { QUOTE_MAX_ITEMS, QUOTE_MAX_ITEMS_MESSAGE } from "../../schemas"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import type { QuoteDto } from "../../types"
import { useDebouncedValue, useQuoteCredit } from "../../hooks/useQuotes"
import { useQuoteEditor } from "../../hooks/useQuoteEditor"
import { useQuoteCatalog } from "../../hooks/useQuotes"
import { QuoteItemRows } from "./QuoteItemRows"
import { QuoteProductCatalog } from "./QuoteProductCatalog"
import { SaleBranchField } from "./SaleBranchField"
import { QuoteSummary } from "./QuoteSummary"
import { FieldMessage } from "@/components/crm/field"
import { useQuoteStock } from "@/features/stock/hooks/useQuoteStock"

interface QuoteEditorProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    leadId: string
    clientId: string
    quote?: QuoteDto | null
    /** Chamado depois de salvar (ex.: concluir a conversão que exigia cotação). */
    onSaved?: (quote: QuoteDto) => void
    /** Substitui a descrição padrão do diálogo. */
    description?: string
}

/**
 * Editor de cotação (TEL-002): busca em todo o catálogo ativo, vários produtos com e sem oferta,
 * quantidade e preço negociado acima do piso, total e economia ao vivo e alerta de crédito. Sair
 * com alterações não salvas pede confirmação (MSG-026). O servidor congela e recalcula tudo.
 */
export function QuoteEditor({ open, onOpenChange, leadId, clientId, quote, onSaved, description }: QuoteEditorProps) {
    const { isVisible, panelProps } = useDialogPresence(open)
    const editor = useQuoteEditor({ leadId, quote: quote ?? null, open })
    /** Filial da venda da cotação (ou a padrão do cliente, ao criar): define os preços do catálogo. */
    const branch = useQuoteCatalog(leadId, { oferta: "todos", filialVendaId: editor.filialVendaId }, open)
    const [discarding, setDiscarding] = useState(false)
    const total = useDebouncedValue(editor.total, 600)
    const credit = useQuoteCredit(leadId, total, open && total > 0)
    // Estoque (issue #116): na filial da venda (a do cliente, por padrão); só aviso.
    const productIds = useMemo(() => [...editor.selected], [editor.selected])
    const stock = useQuoteStock(open ? productIds : [], { clientId, filialId: branch.data?.filialVenda?.id ?? quote?.filialVenda?.id ?? null })

    const requestClose = () => (editor.dirty ? setDiscarding(true) : onOpenChange(false))
    const submit = editor.submit((saved) => {
        onSaved?.(saved)
        onOpenChange(false)
    })

    if (!isVisible) return null
    return (
        <>
            <Dialog open={isVisible} onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}>
                <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col overflow-hidden rounded-2xl p-0">
                    <motion.div {...panelProps} className="flex min-h-0 flex-col">
                        <DialogHeader className="border-b px-6 py-4">
                            <DialogTitle>{quote ? "Editar cotação" : "Nova cotação"}</DialogTitle>
                            <DialogDescription>
                                {description ?? "Qualquer produto ativo do catálogo, com ou sem oferta. O preço de entrada é o mínimo: você pode aumentar, nunca diminuir."}
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
                            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                                <SaleBranchField value={branch.data?.filialVenda ?? quote?.filialVenda ?? null} hasItems={editor.fields.length > 0} onChange={editor.changeBranch} disabled={editor.save.isPending} />
                                <QuoteProductCatalog leadId={leadId} open={open} filialVendaId={editor.filialVendaId} selected={editor.selected} onAdd={editor.add} full={editor.fields.length >= QUOTE_MAX_ITEMS} />
                                {editor.fields.length >= QUOTE_MAX_ITEMS && <p className="text-xs text-amber-700 dark:text-amber-300">{QUOTE_MAX_ITEMS_MESSAGE}</p>}
                                <div className="space-y-2 pt-1" data-testid="quote-items-divider">
                                    <Separator />
                                    <h3 className="text-sm font-semibold">
                                        Itens da cotação (<AnimatedNumber value={editor.fields.length} />)
                                    </h3>
                                </div>
                                <QuoteItemRows form={editor.form} fields={editor.fields} lines={editor.lines} onRemove={editor.remove} stock={stock} />
                                <FieldMessage message={editor.form.formState.errors.itens?.message} />
                            </div>
                            <DialogFooter className="flex-col items-stretch gap-3 border-t px-6 py-4 sm:flex-row sm:items-center">
                                <QuoteSummary total={editor.total} economia={editor.economia} credit={credit.data?.avaliacao} />
                                <div className="flex justify-end gap-2">
                                    <Button type="button" variant="outline" onClick={requestClose}>
                                        Cancelar
                                    </Button>
                                    <Button type="submit" disabled={editor.save.isPending || editor.fields.length === 0 || editor.invalid}>
                                        {editor.save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                        Salvar cotação
                                    </Button>
                                </div>
                            </DialogFooter>
                        </form>
                    </motion.div>
                </DialogContent>
            </Dialog>
            <UnsavedChangesDialog
                open={discarding}
                onContinue={() => setDiscarding(false)}
                onDiscard={() => {
                    setDiscarding(false)
                    onOpenChange(false)
                }}
            />
        </>
    )
}
