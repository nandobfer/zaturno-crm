"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FileText } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { tabSwap } from "@/components/motion/presets"
import { TemplateMessagePreview } from "@/features/conversations/components/templates/TemplateMessagePreview"
import { PROPOSAL_CAPTION_MAX } from "../../constants"
import type { useProposalSendOptions } from "../../hooks/useProposalSendOptions"
import { isWindowOpen, type ProposalSendDraft } from "../../utils/send-draft"
import { ProposalRecipientList } from "./ProposalRecipientList"
import { ProposalTemplateFields } from "./ProposalTemplateFields"

interface SendProposalFormProps {
    send: ReturnType<typeof useProposalSendOptions>
    draft: ProposalSendDraft
    onDraft: (draft: ProposalSendDraft) => void
    fileName: string
}

/**
 * Envio da proposta (TEL-005): destinatário, mensagem que acompanha o PDF (janela aberta) ou
 * modelo de mensagem com documento (janela fechada) e a prévia de como o cliente recebe.
 */
export function SendProposalForm({ send, draft, onDraft, fileName }: SendProposalFormProps) {
    const recipient = send.recipient
    const open = isWindowOpen(recipient)
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
            <div className="space-y-4">
                <div className="space-y-1.5">
                    <p className="text-sm font-medium">Quem recebe</p>
                    <ProposalRecipientList recipients={send.recipients} value={draft.contactId} onChange={send.selectContact} />
                </div>
                <AnimatePresence mode="wait" initial={false}>
                    {recipient && !recipient.bloqueio && (
                        <motion.div key={open ? "documento" : "modelo"} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                            {open ? (
                                <div className="space-y-1.5">
                                    <Label htmlFor="proposta-legenda">Mensagem junto do PDF</Label>
                                    <Textarea id="proposta-legenda" rows={4} maxLength={PROPOSAL_CAPTION_MAX} value={draft.legenda} onChange={(event) => onDraft({ ...draft, legenda: event.target.value })} />
                                    <p className="text-right text-[11px] text-muted-foreground">
                                        {draft.legenda.length}/{PROPOSAL_CAPTION_MAX}
                                    </p>
                                </div>
                            ) : (
                                <ProposalTemplateFields
                                    contactName={recipient.nome}
                                    templates={send.documentList}
                                    template={send.template}
                                    values={draft.values}
                                    onTemplate={(templateId) => onDraft({ ...draft, templateId, values: { parametros: {} } })}
                                    onValues={(values) => onDraft({ ...draft, values })}
                                />
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
            <div className="space-y-1.5">
                <p className="text-sm font-medium">Como o cliente recebe</p>
                {recipient && !open && send.template ? (
                    <TemplateMessagePreview template={send.template} values={draft.values} headerFileName={fileName} />
                ) : (
                    <DocumentBubble fileName={fileName} caption={open ? draft.legenda : ""} />
                )}
            </div>
        </div>
    )
}

/** Prévia do documento com a mensagem, no visual da conversa do WhatsApp. */
function DocumentBubble({ fileName, caption }: { fileName: string; caption: string }) {
    return (
        <div className="wa-chat-bg rounded-lg p-3" aria-label="Prévia da mensagem">
            <div className="max-w-[88%] overflow-hidden rounded-lg rounded-tl-none bg-wa-in text-[13.5px] leading-snug text-wa-text shadow-sm">
                <div className="m-1 flex items-center gap-2 rounded-md bg-black/5 p-2 dark:bg-white/5">
                    <FileText className="h-8 w-8 shrink-0 text-red-600" aria-hidden />
                    <span className="min-w-0">
                        <span className="block truncate font-medium">{fileName}</span>
                        <span className="text-[11px] opacity-70">PDF</span>
                    </span>
                </div>
                {caption.trim() && <p className="whitespace-pre-line px-2.5 pb-2 pt-1">{caption}</p>}
            </div>
        </div>
    )
}
