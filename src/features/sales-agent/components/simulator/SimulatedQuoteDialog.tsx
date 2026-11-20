"use client"

import { motion } from "framer-motion"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { QuotePreview } from "@/features/funnel/components/quotes/QuotePreview"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { SIMULATED_QUOTE_NOTICE } from "../../constants"

interface SimulatedQuoteDialogProps {
    quote: QuotePreviewDto | null
    onOpenChange: (open: boolean) => void
}

/** Prévia da cotação que o agente enviaria em PDF, aberta pelo cartão do documento no Simulador. */
export function SimulatedQuoteDialog({ quote, onOpenChange }: SimulatedQuoteDialogProps) {
    return (
        <Dialog open={Boolean(quote)} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92vh] max-w-2xl flex-col overflow-hidden rounded-2xl">
                <DialogHeader>
                    <DialogTitle>Cotação que o agente enviaria</DialogTitle>
                    <DialogDescription>{SIMULATED_QUOTE_NOTICE}</DialogDescription>
                </DialogHeader>
                {quote && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="min-h-0 overflow-y-auto">
                        <QuotePreview quote={quote} selo="Simulação" />
                    </motion.div>
                )}
            </DialogContent>
        </Dialog>
    )
}
