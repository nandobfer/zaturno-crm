"use client"

import { useCallback, useState } from "react"
import { motion } from "framer-motion"
import { Loader2, Send } from "lucide-react"
import { apiErrorCode } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { useProposalSendOptions } from "../../hooks/useProposalSendOptions"
import { useSendProposal } from "../../hooks/useProposals"
import type { ProposalDto } from "../../types"
import { brDate } from "../../utils/proposal-text"
import { defaultCaption, EMPTY_SEND_DRAFT, toSendInput, type ProposalSendDraft } from "../../utils/send-draft"
import { SendProposalForm } from "./SendProposalForm"

interface SendProposalDialogProps {
    leadId: string
    /** Proposta a enviar ("Enviar" ou "Reenviar"); `null` fecha. */
    proposal: ProposalDto | null
    /** Destinatário preferido (contato da conversa aberta no Atendimento); o vendedor pode trocar. */
    preferredContactId?: string | null
    onClose: () => void
}

/**
 * Envio de uma proposta já gerada pela conversa do contato. Proposta desatualizada pede
 * confirmação explícita antes (MSG-015).
 */
export function SendProposalDialog({ leadId, proposal, preferredContactId, onClose }: SendProposalDialogProps) {
    const [last, setLast] = useState<ProposalDto | null>(proposal)
    if (proposal && proposal !== last) setLast(proposal)
    const { isVisible, panelProps } = useDialogPresence(proposal !== null)
    if (!isVisible || !last) return null
    return (
        <Dialog open={isVisible} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col overflow-hidden rounded-2xl p-0">
                <motion.div {...panelProps} className="flex min-h-0 flex-col">
                    {/* Rascunho vive no formulário: remonta a cada proposta. */}
                    <SendBody key={last.id} leadId={leadId} proposal={last} preferredContactId={preferredContactId ?? null} open={proposal !== null} onClose={onClose} />
                </motion.div>
            </DialogContent>
        </Dialog>
    )
}

function SendBody({ leadId, proposal, preferredContactId, open, onClose }: { leadId: string; proposal: ProposalDto; preferredContactId: string | null; open: boolean; onClose: () => void }) {
    const [draft, setDraft] = useState<ProposalSendDraft>(EMPTY_SEND_DRAFT)
    const [confirmOutdated, setConfirmOutdated] = useState(false)
    const onDraft = useCallback((next: ProposalSendDraft) => setDraft(next), [])
    const captionFor = useCallback((name: string) => defaultCaption(name, proposal.numero, brDate(proposal.validaAte)), [proposal.numero, proposal.validaAte])
    const send = useProposalSendOptions(leadId, open, draft, onDraft, captionFor, preferredContactId)
    const mutation = useSendProposal(leadId)

    const submit = (confirmarDesatualizada: boolean) => {
        if (!send.recipient) return
        if (proposal.desatualizada && !confirmarDesatualizada) return setConfirmOutdated(true)
        mutation.mutate(
            { proposalId: proposal.id, input: { ...toSendInput(draft, send.recipient, send.template), ...(confirmarDesatualizada ? { confirmarDesatualizada: true } : {}) }, contatoNome: send.recipient.nome },
            {
                onSuccess: onClose,
                onError: (error) => apiErrorCode(error) === "PROPOSAL_OUTDATED" && setConfirmOutdated(true),
            },
        )
    }

    return (
        <>
            <DialogHeader className="border-b px-6 py-4">
                <DialogTitle>
                    Enviar {proposal.categoria.titulo.toLowerCase()} nº {proposal.numero} v{proposal.versao}
                </DialogTitle>
                <DialogDescription>Pela conversa do contato no atendimento. A entrega e a leitura aparecem aqui em tempo real.</DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <SendProposalForm send={send} draft={draft} onDraft={onDraft} fileName={proposal.fileName} />
            </div>
            <DialogFooter className="items-center gap-2 border-t px-6 py-4">
                {send.problem && <p className="mr-auto text-xs text-muted-foreground">{send.problem}</p>}
                <Button variant="outline" onClick={onClose}>
                    Cancelar
                </Button>
                <Button disabled={Boolean(send.problem) || mutation.isPending} onClick={() => submit(false)}>
                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-2 h-4 w-4" aria-hidden />}
                    Enviar
                </Button>
            </DialogFooter>
            <ConfirmDialog
                open={confirmOutdated}
                onOpenChange={setConfirmOutdated}
                title={`${proposal.categoria.titulo} nº ${proposal.numero} não reflete a cotação atual. Enviar assim mesmo?`}
                description="A cotação foi alterada depois desta proposta. O cliente vai receber os valores da proposta, não os da cotação atual."
                confirmLabel="Enviar versão desatualizada"
                onConfirm={() => {
                    setConfirmOutdated(false)
                    submit(true)
                }}
            />
        </>
    )
}
