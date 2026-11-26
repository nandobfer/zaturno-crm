"use client"

import { useState } from "react"
import { Home, Mail, MapPin, UserCheck, UserX } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Drawer } from "@/components/zaturno/drawer"
import { Skeleton } from "@/components/zaturno/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { EmptyState } from "@/components/feedback/EmptyState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { formatAddress } from "../utils/address"
import { formatDocument } from "../utils/document"
import { useClient } from "../hooks/useClients"
import { ClientEditDialog } from "./ClientEditDialog"
import { ClientBranchButton, ClientBranchField } from "./ClientBranchField"
import { ClientHistoryDialog } from "./ClientHistoryDialog"
import { ContactsSection } from "./profile/ContactsSection"
import { MemoriesSection } from "./profile/MemoriesSection"
import { ClientAgentMemories } from "@/features/sales-agent/components/memories/ClientAgentMemories"
import { ClientSourcePanels } from "./source-panels/ClientSourcePanels"
import { PurchaseStatusBadge } from "./PurchaseStatusBadge"
import { ClientImportanceFacts } from "@/features/client-importance/components/ClientImportanceFacts"
import { PurchaseTags } from "./PurchaseTags"
import { ClientHighlights } from "@/features/custom-fields/components/client/ClientHighlights"
import { ClientCustomFieldsSection } from "@/features/custom-fields/components/client/ClientCustomFieldsSection"
import { OptOutNotice } from "./page/OptOutNotice"
import { clientSellerLabel } from "../utils/client-bolsao"
import { ClientClassificadorFacts } from "@/features/classificador/components/client/ClientClassificadorFacts"

interface ClientSheetProps {
    clientId: string | null
    onOpenChange: (open: boolean) => void
}

/** Ficha básica do cliente na tela de clientes: dados, contatos e memórias. */
export function ClientSheet({ clientId, onOpenChange }: ClientSheetProps) {
    const { can } = usePermissions()
    const { data: client, isLoading, isError, error, refetch } = useClient(clientId)
    // 404 = o cliente não existe mais para quem vê (ex.: a filial foi trocada para uma fora do escopo dele).
    const notFound = (error as { response?: { status?: number } } | null)?.response?.status === 404
    const [editing, setEditing] = useState(false)
    const [historyOpen, setHistoryOpen] = useState(false)

    const title = client ? client.razaoSocial : isError ? "Cliente indisponível" : "Carregando cliente"
    const description = client ? [formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ") || undefined : undefined

    return (
        <Drawer open={Boolean(clientId)} onOpenChange={onOpenChange} title={title} description={description} size="lg" className="sm:max-w-xl">
            {isLoading || !client ? (
                isError ? (
                    notFound ? (
                        <EmptyState icon={UserX} title="Cliente não encontrado" description="Ele não existe ou está fora do seu escopo (por exemplo, mudou para uma filial que você não acompanha)." />
                    ) : (
                        <ErrorState onRetry={() => void refetch()} />
                    )
                ) : (
                    <div className="space-y-4" aria-busy="true">
                        <Skeleton shape="rect" width="66%" height="1.75rem" />
                        <Skeleton width="50%" />
                        <Skeleton shape="rect" height="8rem" />
                        <Skeleton shape="rect" height="8rem" />
                    </div>
                )
            ) : (
                <div className="space-y-6">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(client.externo || client.situacaoCompra.status !== "sem_compra") && <PurchaseStatusBadge situacao={client.situacaoCompra} ultimaCompraEm={client.ultimaCompraEm} />}
                            <PurchaseTags tags={client.tags} />
                            <ClientHighlights campos={client.campos} />
                        </div>
                        <ClientImportanceFacts importancia={client.importancia} ultimaCompraEm={client.ultimaCompraEm} className="pt-1" />
                        <ClientClassificadorFacts clientId={client.id} clientName={client.razaoSocial} className="pt-1" />
                    </div>
                    {client.optOut && <OptOutNotice motivo={client.optOut.motivo} />}
                    <section className="grid gap-2 rounded-xl border p-3 text-sm sm:grid-cols-2">
                        <ClientBranchField client={client} className="sm:col-span-2" />
                        <span className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-muted-foreground" aria-hidden /> {[client.cidade, client.uf].filter(Boolean).join(" / ") || "—"}
                        </span>
                        {client.email && (
                            <a href={`mailto:${client.email}`} className="flex min-w-0 items-center gap-2 hover:underline sm:col-span-2">
                                <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> <span className="truncate">{client.email}</span>
                            </a>
                        )}
                        {client.endereco && (
                            <span className="flex items-start gap-2 sm:col-span-2">
                                <Home className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> {formatAddress(client.endereco)}
                            </span>
                        )}
                        <span className="flex items-center gap-2 sm:col-span-2">
                            <UserCheck className="h-4 w-4 text-muted-foreground" aria-hidden /> {clientSellerLabel(client)}
                        </span>
                        <div className="flex flex-wrap gap-2 sm:col-span-2">
                            {can("clients.edit") && (
                                <Button size="sm" iconBefore="pencil" onClick={() => setEditing(true)}>
                                    Editar dados
                                </Button>
                            )}
                            <ClientBranchButton client={client} />
                            <Button size="sm" appearance="subtle" iconBefore="rotate-ccw-clock" onClick={() => setHistoryOpen(true)}>
                                Histórico de alterações
                            </Button>
                        </div>
                    </section>
                    <ClientCustomFieldsSection campos={client.campos} lockedSource={client.externo?.fonte ?? null} />
                    <ContactsSection clientId={client.id} clientName={client.razaoSocial} clientOptOut={Boolean(client.optOut)} contacts={client.contatos} canEdit={can("clients.edit")} />
                    <MemoriesSection clientId={client.id} memories={client.memorias} canEdit={can("clients.memories")} />
                    <ClientAgentMemories clientId={client.id} />
                    <ClientSourcePanels clientId={client.id} />
                    <ClientEditDialog client={client} open={editing} onOpenChange={setEditing} />
                    <ClientHistoryDialog clientId={client.id} clientName={client.razaoSocial} open={historyOpen} onOpenChange={setHistoryOpen} />
                </div>
            )}
        </Drawer>
    )
}
