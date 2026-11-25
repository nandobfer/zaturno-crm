"use client"

import Link from "next/link"
import { ClientCheckInButton } from "@/features/visits/components/client/ClientCheckInButton"
import { useState } from "react"
import { HandHelping } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { StatusBadge } from "@/components/crm/status-badge"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { formatDocument } from "../../utils/document"
import type { ClientProfileDto } from "../../types"
import { ClientEditDialog } from "../ClientEditDialog"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { RequestClientDialog } from "@/features/portfolios/components/requests/RequestClientDialog"
import { PageHeader } from "@/features/layout/components/PageHeader"

/**
 * Cabeçalho da página do cliente: razão social, selo de opt-out, documento · nome fantasia e só
 * as ações — "Pedir para minha carteira" (issue #88: quem pode pedir e vê o Bolsão, cliente de outro
 * dono ou sem dono), "Check-in" (Visitas ligado, issue #51), "Ver no funil" (cliente com lead e quem vê o funil)
 * e "Editar dados" (quem edita).
 */
export function ClientPageHeader({ client, slug }: { client: ClientProfileDto; slug: string }) {
    const { can } = usePermissions()
    const { data: me } = useCurrentUser()
    const [editing, setEditing] = useState(false)
    const [requesting, setRequesting] = useState(false)
    const showFunnel = Boolean(client.lead) && can("funnel.view")
    const showEdit = can("clients.edit")
    const showRequest = can("clients.portfolio.request") && can("conversations.bolsao") && Boolean(me?._id) && client.vendedorId !== me?._id

    return (
        <>
            <PageHeader
                title={client.razaoSocial}
                trail={{ label: "Clientes", href: `/${slug}/clientes` }}
                titleAdornment={client.optOut && <StatusBadge tone="warning">Opt-out</StatusBadge>}
                description={[formatDocument(client.documento), client.nomeFantasia].filter(Boolean).join(" · ") || undefined}
                actions={
                    <>
                        <ClientCheckInButton client={{ id: client.id, nome: client.razaoSocial }} nivel={client.importancia?.nivel ?? null} />
                        {showRequest && (
                            <Button size="sm" onClick={() => setRequesting(true)}>
                                <HandHelping className="h-4 w-4" aria-hidden /> Pedir para minha carteira
                            </Button>
                        )}
                        {showFunnel && (
                            <Button asChild size="sm" iconBefore="square-kanban">
                                <Link href={`/${slug}/funil/${client.id}`}>Ver no funil</Link>
                            </Button>
                        )}
                        {showEdit && (
                            <Button size="sm" appearance="primary" iconBefore="pencil" onClick={() => setEditing(true)}>
                                Editar dados
                            </Button>
                        )}
                    </>
                }
            />
            {showEdit && <ClientEditDialog client={client} open={editing} onOpenChange={setEditing} />}
            {showRequest && (
                <RequestClientDialog client={requesting ? { id: client.id, nome: client.razaoSocial, donoNome: client.vendedorId ? client.vendedorNome : null } : null} onOpenChange={(open) => !open && setRequesting(false)} />
            )}
        </>
    )
}
