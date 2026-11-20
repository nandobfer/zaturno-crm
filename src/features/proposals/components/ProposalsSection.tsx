"use client"

import { useState } from "react"
import { FileSignature, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { ExpandableList } from "@/components/crm/expandable-list"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { LostReasonDialog } from "@/features/funnel/components/LostReasonDialog"
import { useQuotes } from "@/features/funnel/hooks/useQuotes"
import type { LeadCardDto } from "@/features/funnel/types"
import { inGender } from "../constants"
import { useLeadProposals, useOpenProposalPdf, useProposalResult } from "../hooks/useProposals"
import type { ProposalDto } from "../types"
import { proposalRowActions } from "../utils/proposal-actions"
import { ProposalRow } from "./ProposalRow"
import { SendProposalDialog } from "./send/SendProposalDialog"
import { ProposalWizard } from "./wizard/ProposalWizard"

interface ProposalsSectionProps {
    lead: LeadCardDto | null
    /** Assistente aberto (`undefined` = fechado; `null` = sem cotação escolhida). */
    wizardQuoteId: string | null | undefined
    onOpenWizard: (quoteId: string | null) => void
    onCloseWizard: () => void
    onChanged: () => void
    /** Destinatário preferido do envio (painel do Atendimento: o contato da conversa aberta). */
    preferredContactId?: string | null
}

/** Faixas da seção (D5): 1 item recolhida; "Ver mais" até 3; acima, rolagem interna. */
const COLLAPSED = 1
const MAX = 3

/**
 * Propostas do cliente (TEL-003): versões com situação de entrega e selos, abrir e baixar o PDF,
 * enviar ou reenviar, gerar nova versão e registrar o resultado (aprovada, reprovada com motivo,
 * trocar e desfazer). Aprovar só registra: a conversão continua no funil (RN-022). Lead perdido:
 * só leitura (RN-052).
 */
export function ProposalsSection({ lead, wizardQuoteId, onOpenWizard, onCloseWizard, preferredContactId }: ProposalsSectionProps) {
    const { can } = usePermissions()
    const visible = Boolean(lead && can("proposals.view"))
    const proposals = useLeadProposals(visible ? lead!.id : null)
    const quotes = useQuotes(visible ? lead!.id : null)
    const pdf = useOpenProposalPdf()
    const result = useProposalResult(lead?.id ?? "")
    const [sending, setSending] = useState<ProposalDto | null>(null)
    const [rejecting, setRejecting] = useState<ProposalDto | null>(null)
    const [undoing, setUndoing] = useState<ProposalDto | null>(null)
    if (!lead || !visible) return null

    const readOnly = lead.etapa === "perdido"
    const permissions = { create: can("proposals.create"), send: can("proposals.send") }
    const hasQuote = !readOnly && Boolean(quotes.data?.some((quote) => quote.status === "aberta" && quote.itens.length > 0))
    const g = (proposal: ProposalDto, feminine: string) => inGender(feminine, proposal.categoria.artigo)

    return (
        <section className="space-y-3 rounded-xl border p-4" aria-labelledby="propostas-title">
            <div className="flex items-center justify-between">
                <h2 id="propostas-title" className="flex items-center gap-2 text-sm font-semibold">
                    <FileSignature className="h-4 w-4 text-primary" aria-hidden /> Propostas
                </h2>
                {permissions.create && hasQuote && (
                    <Button size="sm" variant="outline" onClick={() => onOpenWizard(null)}>
                        <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> Nova proposta
                    </Button>
                )}
            </div>
            {proposals.isLoading ? (
                <Skeleton className="h-16 w-full" />
            ) : proposals.isError ? (
                <ErrorState title="Não foi possível carregar as propostas." onRetry={() => void proposals.refetch()} />
            ) : !proposals.data?.length ? (
                <EmptyState
                    icon={FileSignature}
                    className="py-6"
                    title="Nenhuma proposta."
                    description="Gere o PDF a partir de uma cotação aberta e envie pelo WhatsApp."
                    actionLabel={permissions.create && hasQuote ? "Nova proposta" : undefined}
                    onAction={permissions.create && hasQuote ? () => onOpenWizard(null) : undefined}
                />
            ) : (
                <ExpandableList
                    items={proposals.data}
                    getKey={(proposal) => proposal.id}
                    collapsed={COLLAPSED}
                    max={MAX}
                    label="Propostas do lead"
                    renderItem={(proposal) => (
                        <ProposalRow
                            proposal={proposal}
                            actions={proposalRowActions(proposal, permissions, readOnly)}
                            handlers={{
                                onOpenPdf: () => pdf.open(proposal.id, lead.id),
                                onDownloadPdf: () => pdf.download(proposal.id, lead.id),
                                onSend: () => setSending(proposal),
                                onRegenerate: () => onOpenWizard(proposal.quoteId),
                                onApprove: () => result.mutate({ proposalId: proposal.id, input: { resultado: "aprovada" } }),
                                onReject: () => setRejecting(proposal),
                                onUndo: () => setUndoing(proposal),
                            }}
                        />
                    )}
                />
            )}
            <ProposalWizard open={wizardQuoteId !== undefined} leadId={lead.id} quotes={quotes.data ?? []} proposals={proposals.data ?? []} initialQuoteId={wizardQuoteId ?? null} preferredContactId={preferredContactId} onClose={onCloseWizard} />
            <SendProposalDialog leadId={lead.id} proposal={sending} preferredContactId={preferredContactId} onClose={() => setSending(null)} />
            <LostReasonDialog
                leadName={rejecting ? `${rejecting.categoria.titulo} nº ${rejecting.numero} v${rejecting.versao}` : null}
                title={rejecting ? `Marcar como ${g(rejecting, "reprovada")}` : undefined}
                description={
                    rejecting
                        ? `Por que o cliente não aprovou ${rejecting.categoria.artigo} ${rejecting.categoria.titulo.toLowerCase()} nº ${rejecting.numero}? A cotação continua aberta para renegociar; esta versão não poderá ser reenviada.`
                        : undefined
                }
                confirmLabel={rejecting ? `Marcar como ${g(rejecting, "reprovada")}` : undefined}
                onOpenChange={(open) => !open && setRejecting(null)}
                onConfirm={(motivo) => {
                    if (rejecting) result.mutate({ proposalId: rejecting.id, input: { resultado: "reprovada", motivo } })
                    setRejecting(null)
                }}
            />
            <ConfirmDialog
                open={undoing !== null}
                onOpenChange={(open) => !open && setUndoing(null)}
                title="Desfazer o resultado?"
                description={undoing ? `${undoing.categoria.titulo} nº ${undoing.numero} volta para Aguardando cliente. A conversão ou a perda do lead não são desfeitas.` : ""}
                confirmLabel="Desfazer resultado"
                onConfirm={() => {
                    if (undoing) result.mutate({ proposalId: undoing.id, undo: true })
                    setUndoing(null)
                }}
            />
        </section>
    )
}
