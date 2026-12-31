"use client"

import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { useState } from "react"
import { ArrowLeft, BellOff, Home, Mail, MapPin, UserCheck } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { ClientSourcePanels } from "../source-panels/ClientSourcePanels"
import { PurchaseStatusBadge } from "../PurchaseStatusBadge"
import { ClientImportanceFacts } from "@/features/client-importance/components/ClientImportanceFacts"
import { PurchaseTags } from "../PurchaseTags"
import { ClientClassificadorFacts } from "@/features/classificador/components/client/ClientClassificadorFacts"
import { Button } from "@/components/zaturno/button"
import { ClientBranchButton, ClientBranchField } from "../ClientBranchField"
import { ClientHistoryDialog } from "../ClientHistoryDialog"
import { ClientHighlights } from "@/features/custom-fields/components/client/ClientHighlights"
import { ClientCustomFieldsSection } from "@/features/custom-fields/components/client/ClientCustomFieldsSection"
import { fadeUp } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { clientKeys, useClient } from "../../hooks/useClients"
import { formatAddress } from "../../utils/address"
import { formatDocument } from "../../utils/document"
import { ContactsSection } from "./ContactsSection"
import { ConversationPreviewCard } from "./ConversationPreviewCard"
import { ClientStartConversationButton } from "@/features/conversations/components/new-conversation/ClientStartConversationButton"
import { JourneySection } from "@/features/marketing/components/journey/JourneySection"
import { HistorySection } from "./HistorySection"
import { MemoriesSection } from "./MemoriesSection"
import { ClientAgentMemories } from "@/features/sales-agent/components/memories/ClientAgentMemories"
import { QuotesSection } from "./QuotesSection"
import { ProposalsSection } from "@/features/proposals/components/ProposalsSection"
import { useFunnelRealtime } from "@/features/funnel/hooks/useFunnelRealtime"
import { StageSection } from "./StageSection"
import { ClientPortfolioHistory } from "../portfolio-history/ClientPortfolioHistory"
import { clientSellerLabel } from "../../utils/client-bolsao"
import { useDocumentTitle } from "@/features/layout/hooks/useDocumentTitle"

/**
 * Ficha completa do cliente em página própria com endereço compartilhável.
 * Voltar preserva os filtros do funil (a query string vem junto na navegação).
 */
export function ClientProfilePage({ clientId, backSearch }: { clientId: string; backSearch: string }) {
    const slug = useCompanySlug()
    const queryClient = useQueryClient()
    const { can } = usePermissions()
    const { data: client, isLoading, isError, refetch } = useClient(clientId)
    useDocumentTitle(client?.razaoSocial)
    const refresh = () => void queryClient.invalidateQueries({ queryKey: clientKeys.detail(slug, clientId) })
    const [historyOpen, setHistoryOpen] = useState(false)
    // Assistente de proposta: `undefined` = fechado; `null` = aberto sem cotação escolhida.
    const [wizardQuoteId, setWizardQuoteId] = useState<string | null | undefined>(undefined)
    // Cotações, propostas, entrega e resposta atualizam sem recarregar (RN-035).
    useFunnelRealtime()

    return (
        <div className="space-y-4">
            <Link href={`/${slug}/funil${backSearch}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Voltar ao funil
            </Link>
            {isLoading ? (
                <div className="space-y-3" aria-busy="true">
                    <Skeleton shape="rect" width="50%" height="2.5rem" />
                    <Skeleton shape="rect" height="10rem" />
                </div>
            ) : isError || !client ? (
                <ErrorState onRetry={() => void refetch()} />
            ) : (
                <motion.div variants={fadeUp} initial="hidden" animate="visible" className="space-y-4">
                    <header className="space-y-1">
                        <h1 className="text-lg font-semibold md:text-2xl">{client.razaoSocial}</h1>
                        {(client.documento || client.nomeFantasia) && (
                            <p className="text-sm text-muted-foreground">{[formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ")}</p>
                        )}
                        <ClientBranchField client={client} className="pt-1 text-sm" />
                        <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {[client.cidade, client.uf].filter(Boolean).join(" / ") || "—"}</span>
                            <span className="flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" aria-hidden /> {clientSellerLabel(client)}</span>
                            {client.email && <a href={`mailto:${client.email}`} className="flex items-center gap-1 hover:underline"><Mail className="h-3.5 w-3.5" aria-hidden /> {client.email}</a>}
                            {client.endereco && <span className="flex items-center gap-1"><Home className="h-3.5 w-3.5" aria-hidden /> {formatAddress(client.endereco)}</span>}
                            {client.optOut && <span className="flex items-center gap-1 text-warning"><BellOff className="h-3.5 w-3.5" aria-hidden /> Opt-out</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {(client.externo || client.situacaoCompra.status !== "sem_compra") && <PurchaseStatusBadge situacao={client.situacaoCompra} ultimaCompraEm={client.ultimaCompraEm} />}
                            <PurchaseTags tags={client.tags} />
                            <ClientHighlights campos={client.campos} />
                            <ClientBranchButton client={client} className="h-7 px-2 text-xs" />
                            <Button size="sm" appearance="subtle" iconBefore="rotate-ccw-clock" className="h-7 px-2 text-xs" onClick={() => setHistoryOpen(true)}>
                                Histórico de alterações
                            </Button>
                        </div>
                        <ClientImportanceFacts importancia={client.importancia} ultimaCompraEm={client.ultimaCompraEm} className="pt-1" />
                        <ClientClassificadorFacts clientId={client.id} clientName={client.razaoSocial} className="pt-1" />
                        <ClientHistoryDialog clientId={client.id} clientName={client.razaoSocial} open={historyOpen} onOpenChange={setHistoryOpen} />
                    </header>
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                        <div className="space-y-4">
                            <StageSection lead={client.lead} onChanged={refresh} />
                            <QuotesSection lead={client.lead} onPropose={setWizardQuoteId} />
                            <ProposalsSection lead={client.lead} wizardQuoteId={wizardQuoteId} onOpenWizard={setWizardQuoteId} onCloseWizard={() => setWizardQuoteId(undefined)} onChanged={refresh} />
                            <JourneySection leadId={client.lead?.id ?? null} contacts={client.contatos} />
                            <HistorySection leadId={client.lead?.id ?? null} />
                        </div>
                        <div className="space-y-4">
                            {can("conversations.view") && (
                                <ConversationPreviewCard
                                    slug={slug}
                                    preview={client.conversa}
                                    contactName={client.razaoSocial}
                                    optOut={Boolean(client.optOut)}
                                    startAction={can("conversations.send_template") && !client.optOut ? <ClientStartConversationButton client={client} /> : null}
                                />
                            )}
                            <ClientCustomFieldsSection campos={client.campos} lockedSource={client.externo?.fonte ?? null} />
                            <div className="rounded-xl border p-4">
                                <ContactsSection clientId={client.id} clientName={client.razaoSocial} clientOptOut={Boolean(client.optOut)} contacts={client.contatos} canEdit={can("clients.edit")} />
                            </div>
                            <ClientPortfolioHistory periods={client.carteiraHistorico ?? []} className="rounded-xl border p-4" />
                            <div className="rounded-xl border p-4">
                                <MemoriesSection clientId={client.id} memories={client.memorias} canEdit={can("clients.memories")} />
                            </div>
                            <ClientAgentMemories clientId={client.id} className="rounded-xl border p-4" />
                            <ClientSourcePanels clientId={client.id} />
                        </div>
                    </div>
                </motion.div>
            )}
        </div>
    )
}
