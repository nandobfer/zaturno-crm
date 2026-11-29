"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { motion } from "framer-motion"
import { BellOff, Building2, ExternalLink, MapPin, UserCheck, Warehouse } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStockAccess } from "@/features/stock/hooks/useStock"
import { StockLookupDialog } from "@/features/stock/components/StockLookupDialog"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { fadeUp } from "@/components/motion/presets"
import { clientKeys, useClient } from "@/features/clients/hooks/useClients"
import { formatDocument } from "@/features/clients/utils/document"
import { ContactsSection } from "@/features/clients/components/profile/ContactsSection"
import { HistorySection } from "@/features/clients/components/profile/HistorySection"
import { MemoriesSection } from "@/features/clients/components/profile/MemoriesSection"
import { QuotesSection } from "@/features/clients/components/profile/QuotesSection"
import { StageSection } from "@/features/clients/components/profile/StageSection"
import { ClientSourcePanels } from "@/features/clients/components/source-panels/ClientSourcePanels"
import { ProposalsSection } from "@/features/proposals/components/ProposalsSection"
import { useLeadDocumentsRealtime } from "@/features/funnel/hooks/useLeadDocumentsRealtime"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { PurchaseStatusBadge } from "@/features/clients/components/PurchaseStatusBadge"
import { ClientImportanceFacts } from "@/features/client-importance/components/ClientImportanceFacts"
import { PurchaseTags } from "@/features/clients/components/PurchaseTags"
import { ContactMemoriesSection } from "@/features/sales-agent/components/conversation/ContactMemoriesSection"
import { ClientAgentMemories } from "@/features/sales-agent/components/memories/ClientAgentMemories"
import { clientSellerLabel } from "@/features/clients/utils/client-bolsao"

export interface ClientPanelHeader {
    title: string
    description: string
}

export interface ClientPanelContentProps {
    slug: string
    clientId: string | null
    /** Conversa aberta: memórias do contato registradas pelo Agente Vendedor (quando o contato não tem cliente). */
    conversationId?: string
    /** Contato da conversa aberta: destinatário já escolhido no envio de propostas (issue #218). */
    contactId?: string
    /** Painel visível: só então carrega a ficha e assina o tempo real do lead. */
    open: boolean
    /** Cabeçalho do formato (modal ou coluna) com o título e a descrição do cliente. */
    renderHeader: (header: ClientPanelHeader) => ReactNode
    /** Envolve as seções numa área própria (ex.: rolagem só do conteúdo, com o cabeçalho fixo). */
    bodyClassName?: string
}

/**
 * Conteúdo do painel do cliente da conversa, comum ao modal (`ClientSidePanel`) e à coluna ao lado
 * da conversa (`ClientDockedPanel`): as MESMAS seções da ficha, propostas e,
 * no fim, os painéis da fonte de clientes (issue #218).
 */
export function ClientPanelContent({ slug, clientId, conversationId, contactId, open, renderHeader, bodyClassName }: ClientPanelContentProps) {
    const queryClient = useQueryClient()
    const { can } = usePermissions()
    const { data: client, isLoading, isError, refetch } = useClient(open ? clientId : null)
    const refresh = () => clientId && void queryClient.invalidateQueries({ queryKey: clientKeys.detail(slug, clientId) })
    // "Consultar estoque" (issue #116): só com `stock.view` e a empresa com fonte de estoque.
    const stock = useStockAccess()
    const [stockOpen, setStockOpen] = useState(false)
    // Assistente de proposta (issue #218): `undefined` = fechado; `null` = sem cotação escolhida.
    // Fechar o painel ou trocar de cliente descarta o assistente aberto.
    const [wizardQuoteId, setWizardQuoteId] = useState<string | null | undefined>(undefined)
    const session = open ? clientId : null
    const [lastSession, setLastSession] = useState(session)
    if (session !== lastSession) {
        setLastSession(session)
        setWizardQuoteId(undefined)
    }
    // Cotações, propostas, entrega e resultado do lead atualizam sem recarregar (como na ficha).
    useLeadDocumentsRealtime(open ? client?.lead?.id ?? null : null, open ? clientId : null)

    const header = {
        title: client?.razaoSocial ?? "Dados do cliente",
        description: client ? [formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ") : "Ficha do cliente vinculada a esta conversa.",
    }

    const body = !clientId ? (
                <div className="mt-6 space-y-4">
                    <p className="text-sm text-muted-foreground">Contato não identificado: vincule-o a um cliente para ver a ficha.</p>
                    {open && conversationId && <ContactMemoriesSection conversationId={conversationId} />}
                </div>
            ) : isLoading ? (
                <div className="mt-6 space-y-3" aria-busy="true">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-32 w-full" />
                    <Skeleton className="h-24 w-full" />
                </div>
            ) : isError || !client ? (
                <ErrorState onRetry={() => void refetch()} />
            ) : (
                <motion.div variants={fadeUp} initial="hidden" animate="visible" className="mt-4 space-y-4">
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1"><Building2 className="h-3.5 w-3.5" aria-hidden /> {client.filialNome ?? "—"}</span>
                        <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {[client.cidade, client.uf].filter(Boolean).join(" / ") || "—"}</span>
                        <span className="flex items-center gap-1"><UserCheck className="h-3.5 w-3.5" aria-hidden /> {clientSellerLabel(client)}</span>
                        {client.optOut && <span className="flex items-center gap-1 text-warning"><BellOff className="h-3.5 w-3.5" aria-hidden /> Opt-out</span>}
                    </div>
                    {(client.externo || client.situacaoCompra.status !== "sem_compra" || client.tags.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(client.externo || client.situacaoCompra.status !== "sem_compra") && <PurchaseStatusBadge situacao={client.situacaoCompra} ultimaCompraEm={client.ultimaCompraEm} />}
                            <PurchaseTags tags={client.tags} />
                        </div>
                    )}
                    <ClientImportanceFacts importancia={client.importancia} ultimaCompraEm={client.ultimaCompraEm} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link href={`/${slug}/funil/${client.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Abrir ficha completa
                        </Link>
                        {stock.enabled && (
                            <Button type="button" size="sm" variant="outline" onClick={() => setStockOpen(true)}>
                                <Warehouse className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Consultar estoque
                            </Button>
                        )}
                    </div>
                    <StageSection lead={client.lead} onChanged={refresh} />
                    <QuotesSection lead={client.lead} onPropose={setWizardQuoteId} />
                    <ProposalsSection
                        lead={client.lead}
                        wizardQuoteId={wizardQuoteId}
                        onOpenWizard={setWizardQuoteId}
                        onCloseWizard={() => setWizardQuoteId(undefined)}
                        onChanged={refresh}
                        preferredContactId={contactId ?? null}
                    />
                    <div className="rounded-xl border p-4">
                        <ContactsSection clientId={client.id} clientName={client.razaoSocial} clientOptOut={Boolean(client.optOut)} contacts={client.contatos} canEdit={can("clients.edit")} />
                    </div>
                    <div className="rounded-xl border p-4">
                        <MemoriesSection clientId={client.id} memories={client.memorias} canEdit={can("clients.memories")} />
                    </div>
                    <ClientAgentMemories clientId={client.id} className="rounded-xl border p-4" />
                    <HistorySection leadId={client.lead?.id ?? null} />
                    <ClientSourcePanels clientId={client.id} />
                </motion.div>
            )

    return (
        <>
            {stock.enabled && <StockLookupDialog open={stockOpen} onOpenChange={setStockOpen} clientId={clientId} />}
            {renderHeader(header)}
            {bodyClassName ? <div className={bodyClassName}>{body}</div> : body}
        </>
    )
}
