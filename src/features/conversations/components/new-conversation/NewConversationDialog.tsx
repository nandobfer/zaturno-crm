"use client"

import { useCallback, useState } from "react"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, Building2, FileText, Loader2, MessageSquarePlus, Send, UserRound } from "lucide-react"
import { tabSwap } from "@/components/motion/presets"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { WizardStepper, type WizardStep } from "@/components/wizard/WizardStepper"
import { cn } from "@/lib/utils"
import { useDialogPresence } from "@/features/cadastros/hooks/useDialogPresence"
import { ClientFormDialog } from "@/features/clients/components/ClientFormDialog"
import { useCompanyBranches, useCompanyHasBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { openConversation as openInInbox } from "../../hooks/useInboxHistory"
import { useNewConversationTemplate } from "../../hooks/useNewConversationData"
import { NEW_CONVERSATION_STEPS, toFlowClient, useNewConversationFlow, type FlowClient, type FlowContact } from "../../hooks/useNewConversationFlow"
import { useScopedPlacement } from "../../hooks/useScopedPlacement"
import type { StartContactDto } from "../../types"
import { ClientStep } from "./ClientStep"
import { ContactStep } from "./ContactStep"
import { TemplateStep } from "./TemplateStep"
import { useSubmitNewConversation } from "../../hooks/useSubmitNewConversation"
import { useOpenWebConversation } from "../../hooks/useOpenWebConversation"

interface NewConversationDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Ficha do cliente: abre na etapa Contato. */
    initialClient?: FlowClient | null
    /** Atalho do contato: já aplica a regra dele (abrir, template ou o motivo do bloqueio). */
    initialContact?: FlowContact | null
}

const STEPS: ReadonlyArray<WizardStep> = [
    { id: "cliente", label: "Cliente", icon: Building2 },
    { id: "contato", label: "Contato", icon: UserRound },
    { id: "template", label: "Template", icon: FileText },
]

const DESCRIPTION = {
    cliente: "Escolha o cliente da sua carteira ou cadastre um novo.",
    contato: "Escolha o número de WhatsApp da conversa e o contato que vai receber a mensagem.",
    template: "Fora da janela de 24 h, a conversa começa por um template aprovado pela Meta.",
} as const

/**
 * Nova conversa: Cliente → Contato → Template no `WizardStepper` do projeto. Escolher
 * um item já avança; o stepper volta a qualquer etapa alcançada sem perder nada. A etapa Template é
 * o mapa de templates da campanha. Tela cheia no celular, diálogo central no desktop.
 */
export function NewConversationDialog(props: NewConversationDialogProps) {
    const { isVisible, panelProps } = useDialogPresence(props.open)
    // Montado só enquanto aberto: cada abertura começa do zero (ou do cliente/contato da ficha).
    if (!isVisible) return null
    return <NewConversationPanel {...props} panelProps={panelProps} />
}

function NewConversationPanel({ onOpenChange, initialClient = null, initialContact = null, panelProps }: NewConversationDialogProps & { panelProps: ReturnType<typeof useDialogPresence>["panelProps"] }) {
    const slug = useCompanySlug()
    const router = useRouter()
    const { can } = usePermissions()
    const flow = useNewConversationFlow(initialClient, initialContact)
    const { state } = flow
    const templateData = useNewConversationTemplate(state)
    const [autoPickId, setAutoPickId] = useState<string | null>(initialContact?.id ?? null)
    const [creatingClient, setCreatingClient] = useState(false)
    const canCreate = can("clients.edit")
    const placement = useScopedPlacement()
    const hasBranches = useCompanyHasBranches()
    const branches = useCompanyBranches("clients")
    const createBlocked = hasBranches.data && branches.data && branches.data.length === 0 ? "Seu escopo não tem filial para cadastrar clientes" : null

    const close = useCallback(() => onOpenChange(false), [onOpenChange])
    const openConversation = useCallback(
        (conversationId: string) => {
            close()
            openInInbox(router, slug, conversationId)
        },
        [close, router, slug],
    )
    const submit = useSubmitNewConversation({ clientId: state.client?.id ?? "", contactId: state.contact?.id ?? "", numberId: state.numberId, onSent: openConversation })
    // ZC-47: pelo WhatsApp Web a conversa abre direto (sem template), para o texto livre.
    const openWeb = useOpenWebConversation(openConversation)
    const clearAutoPick = useCallback(() => setAutoPickId(null), [])
    const { mutate: openWebMutate } = openWeb
    const pickContact = useCallback(
        (contact: StartContactDto) => {
            if (contact.acao === "abrir_conversa" && contact.conversa?.id) return openConversation(contact.conversa.id)
            if (contact.acao === "iniciar" && state.numberId) return openWebMutate({ contactId: contact.id, numberId: state.numberId })
            if (contact.acao === "template") flow.selectContact({ id: contact.id, nome: contact.nome })
        },
        [flow, openConversation, openWebMutate, state.numberId],
    )

    const step = state.step
    const stepIndex = NEW_CONVERSATION_STEPS.indexOf(step)
    const sending = submit.isPending || openWeb.isPending
    return (
        <>
            <Dialog open onOpenChange={onOpenChange}>
                <DialogContent
                    className={cn(
                        "flex h-dvh max-h-dvh max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 transition-[max-width] duration-300 md:h-auto md:max-h-[90vh] md:rounded-2xl",
                        step === "template" ? "md:max-w-5xl" : "md:max-w-2xl",
                    )}
                >
                    <motion.div {...panelProps} className="flex h-full min-h-0 flex-col">
                        <DialogHeader className="shrink-0 space-y-3 border-b border-border px-6 py-4 text-left">
                            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                                <MessageSquarePlus className="h-5 w-5 text-primary" aria-hidden /> Nova conversa
                            </DialogTitle>
                            <DialogDescription>{DESCRIPTION[step]}</DialogDescription>
                            <WizardStepper
                                steps={STEPS}
                                current={stepIndex}
                                maxReachable={flow.maxReachable}
                                disabled={sending}
                                onStepClick={(index) => flow.goTo(NEW_CONVERSATION_STEPS[index]!)}
                                aria-label="Etapas da nova conversa"
                            />
                        </DialogHeader>
                        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.div key={step} variants={tabSwap} initial="hidden" animate="visible" exit="exit">
                                    {step === "cliente" && <ClientStep selected={state.client} onSelect={flow.selectClient} onCreate={canCreate ? () => setCreatingClient(true) : null} createBlocked={createBlocked} />}
                                    {step === "contato" && state.client && (
                                        <ContactStep
                                            client={state.client}
                                            selectedId={state.contact?.id ?? null}
                                            autoPickId={autoPickId}
                                            onAutoPicked={clearAutoPick}
                                            onPick={pickContact}
                                            canCreate={canCreate}
                                            numberId={state.numberId}
                                            onNumberChange={flow.selectNumber}
                                        />
                                    )}
                                    {step === "template" && state.client && state.contact && <TemplateStep flow={flow} data={templateData} disabled={sending} />}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                        <DialogFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t border-border px-6 py-3 sm:justify-between">
                            <Button type="button" variant="ghost" onClick={step === "cliente" ? close : flow.back} disabled={sending}>
                                {step === "cliente" ? (
                                    "Cancelar"
                                ) : (
                                    <>
                                        <ArrowLeft aria-hidden /> Voltar
                                    </>
                                )}
                            </Button>
                            {step === "template" && (
                                <div className="flex min-w-0 items-center gap-3">
                                    {state.draft && templateData.issues.length > 0 && (
                                        <p className="hidden min-w-0 truncate text-xs text-muted-foreground sm:block" title={templateData.issues.join("\n")}>
                                            {templateData.issues[0]}
                                            {templateData.issues.length > 1 ? ` (+${templateData.issues.length - 1})` : ""}
                                        </p>
                                    )}
                                    <Button type="button" onClick={() => templateData.body && submit.mutate(templateData.body)} disabled={!templateData.body || sending}>
                                        {sending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} Enviar template
                                    </Button>
                                </div>
                            )}
                        </DialogFooter>
                    </motion.div>
                </DialogContent>
            </Dialog>
            {canCreate && (
                <ClientFormDialog open={creatingClient} onOpenChange={setCreatingClient} placement={placement} onCreated={(created) => flow.selectClient(toFlowClient(created))} />
            )}
        </>
    )
}
