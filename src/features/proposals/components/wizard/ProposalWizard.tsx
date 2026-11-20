"use client"

import { useEffect, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, ArrowRight, FileDown, FileText, LayoutTemplate, Loader2, Send } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { UnsavedChangesDialog } from "@/components/feedback/UnsavedChangesDialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { WizardStepper, type WizardStep } from "@/components/wizard/WizardStepper"
import { tabSwap } from "@/components/motion/presets"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { QuoteRepriceDialog } from "@/features/funnel/components/quotes/QuoteRepriceDialog"
import { useQuoteCredit } from "@/features/funnel/hooks/useQuotes"
import type { QuoteDto } from "@/features/funnel/types"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useProposalWizard } from "../../hooks/useProposalWizard"
import type { ProposalDto } from "../../types"
import { documentTitle, proposalFileName } from "../../utils/proposal-text"
import { RevalidationDialog } from "../RevalidationDialog"
import { SendProposalForm } from "../send/SendProposalForm"
import { QuoteTemplateStep } from "./QuoteTemplateStep"
import { TextConditionsStep } from "./TextConditionsStep"

const STEPS: WizardStep[] = [
    { id: "cotacao", label: "Cotação e modelo", icon: LayoutTemplate },
    { id: "texto", label: "Texto e condições", icon: FileText },
    { id: "envio", label: "Envio", icon: Send },
]

interface ProposalWizardProps {
    open: boolean
    leadId: string
    quotes: readonly QuoteDto[]
    proposals: readonly ProposalDto[]
    /** Cotação já escolhida ("Gerar proposta" do cartão ou "Gerar nova versão"). */
    initialQuoteId: string | null
    /** Destinatário preferido da etapa Envio (contato da conversa aberta no Atendimento). */
    preferredContactId?: string | null
    onClose: () => void
}

/** Assistente "Nova proposta" (TEL-004): uma sessão por abertura (o formulário remonta). */
export function ProposalWizard(props: ProposalWizardProps) {
    const { isVisible, panelProps } = useDialogPresence(props.open)
    const [session, setSession] = useState(0)
    const [wasOpen, setWasOpen] = useState(props.open)
    const [discarding, setDiscarding] = useState(false)
    const dirty = useRef(false)
    if (props.open !== wasOpen) {
        setWasOpen(props.open)
        if (props.open) setSession((value) => value + 1)
    }
    // Fechar com alterações não salvas pede confirmação (UX-016), por qualquer caminho.
    const requestClose = () => (dirty.current ? setDiscarding(true) : props.onClose())
    if (!isVisible) return null
    return (
        <>
            <Dialog open={isVisible} onOpenChange={(next) => !next && requestClose()}>
                <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col overflow-hidden rounded-2xl p-0" onInteractOutside={(event) => event.preventDefault()}>
                    <motion.div {...panelProps} className="flex min-h-0 flex-col">
                        <WizardBody key={session} {...props} onDirty={(value) => (dirty.current = value)} requestClose={requestClose} />
                    </motion.div>
                </DialogContent>
            </Dialog>
            <UnsavedChangesDialog
                open={discarding}
                onContinue={() => setDiscarding(false)}
                onDiscard={() => {
                    setDiscarding(false)
                    dirty.current = false
                    props.onClose()
                }}
            />
        </>
    )
}

function WizardBody({ open, leadId, quotes, proposals, initialQuoteId, preferredContactId, onClose, onDirty, requestClose }: ProposalWizardProps & { onDirty: (dirty: boolean) => void; requestClose: () => void }) {
    const { can } = usePermissions()
    const wizard = useProposalWizard({ leadId, open, quotes, proposals, initialQuoteId, preferredContactId })
    const credit = useQuoteCredit(leadId, undefined, open)
    const [step, setStep] = useState(0)
    const [withSend, setWithSend] = useState(false)
    const [repricing, setRepricing] = useState<string | null>(null)
    const titulo = wizard.template?.categoria.titulo ?? "Proposta"
    // Bloqueio pelas ofertas (D3) volta para a etapa da validade, onde ficam as saídas.
    const [seenOfferMessage, setSeenOfferMessage] = useState<string | null>(null)
    if (wizard.offerMessage !== seenOfferMessage) {
        setSeenOfferMessage(wizard.offerMessage)
        if (wizard.offerMessage) setStep(1)
    }
    const ready = [wizard.pending[0]!.length === 0, wizard.pending[1]!.length === 0]
    const maxReachable = !ready[0] ? 0 : !ready[1] ? 1 : 2
    const canSend = can("proposals.send")

    const isDirty = wizard.form.formState.isDirty
    useEffect(() => {
        onDirty(isDirty)
    }, [isDirty, onDirty])
    const run = (send: boolean, confirmarPrecos = false) => {
        setWithSend(send)
        void wizard.form.handleSubmit(async (input) => {
            const created = await wizard.generate({ ...input, ...(confirmarPrecos ? { confirmarPrecos: true } : {}) }, send)
            if (!created) return
            wizard.clearPriceCheck()
            if (!send) toast.success(`${documentTitle(created.categoria.titulo, created.numero, created.versao)} ${created.categoria.artigo === "o" ? "gerado" : "gerada"}.`)
            onDirty(false)
            onClose()
        })()
    }

    return (
        <>
            <DialogHeader className="space-y-3 border-b px-6 py-4">
                <div>
                    <DialogTitle>{wizard.previous ? `Nova versão: ${wizard.previous.categoria.titulo} nº ${wizard.previous.numero}` : "Nova proposta"}</DialogTitle>
                    <DialogDescription>Gere o PDF no padrão da filial e envie pela conversa do cliente.</DialogDescription>
                </div>
                <WizardStepper steps={STEPS} current={step} maxReachable={maxReachable} pending={wizard.pending} disabled={wizard.busy} onStepClick={setStep} aria-label="Etapas da proposta" />
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={step} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                        {step === 0 && <QuoteTemplateStep wizard={wizard} credit={credit.data} />}
                        {step === 1 && <TextConditionsStep wizard={wizard} onReprice={setRepricing} />}
                        {step === 2 && (canSend ? <SendProposalForm send={wizard.send} draft={wizard.draft} onDraft={wizard.onDraft} fileName={proposalFileName(wizard.numero ?? "000000", wizard.versao, titulo)} /> : <p className="text-sm text-muted-foreground">Você pode gerar o PDF. O envio pelo WhatsApp exige permissão de enviar propostas.</p>)}
                    </motion.div>
                </AnimatePresence>
            </div>
            <DialogFooter className="items-center gap-2 border-t px-6 py-4">
                {step > 0 && (
                    <Button variant="ghost" className="mr-auto" onClick={() => setStep(step - 1)} disabled={wizard.busy}>
                        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden /> Voltar
                    </Button>
                )}
                <Button variant="outline" onClick={requestClose} disabled={wizard.busy}>
                    Cancelar
                </Button>
                {step < 2 ? (
                    <Button onClick={() => setStep(step + 1)} disabled={!ready[step]}>
                        Avançar <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                    </Button>
                ) : (
                    <>
                        <Button variant="outline" onClick={() => run(false)} disabled={wizard.busy || !ready[1]}>
                            {wizard.busy && !withSend ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <FileDown className="mr-2 h-4 w-4" aria-hidden />}
                            Só gerar o PDF
                        </Button>
                        {canSend && (
                            <Button onClick={() => run(true)} disabled={wizard.busy || !ready[1] || Boolean(wizard.send.problem)}>
                                {wizard.busy && withSend ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                                Gerar e enviar
                            </Button>
                        )}
                    </>
                )}
            </DialogFooter>
            <RevalidationDialog revalidation={wizard.priceCheck} pending={wizard.busy} onCancel={wizard.clearPriceCheck} onConfirm={() => run(withSend, true)} />
            <QuoteRepriceDialog
                leadId={leadId}
                quoteId={repricing}
                onClose={() => {
                    setRepricing(null)
                    wizard.clearOfferMessage()
                }}
            />
        </>
    )
}
