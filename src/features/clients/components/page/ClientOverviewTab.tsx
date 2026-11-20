"use client"

import { ClientCustomFieldsSection } from "@/features/custom-fields/components/client/ClientCustomFieldsSection"
import { ClientStartConversationButton } from "@/features/conversations/components/new-conversation/ClientStartConversationButton"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { ClientProfileDto } from "../../types"
import { ContactsSection } from "../profile/ContactsSection"
import { ConversationPreviewCard } from "../profile/ConversationPreviewCard"
import { MemoriesSection } from "../profile/MemoriesSection"
import { ClientAgentMemories } from "@/features/sales-agent/components/memories/ClientAgentMemories"
import { ClientSourcePanels } from "../source-panels/ClientSourcePanels"
import { ClientTasksSection } from "@/features/tasks/components/client/ClientTasksSection"
import { ClientAppointmentsSection } from "@/features/agenda/components/client/ClientAppointmentsSection"
import { ClientDataCard } from "./ClientDataCard"
import { ClientVisitsSection } from "@/features/visits/components/client/ClientVisitsSection"
import { OptOutNotice } from "./OptOutNotice"
import { ClientPortfolioHistory } from "../portfolio-history/ClientPortfolioHistory"

/**
 * Aba "Visão geral": o perfil completo em duas colunas (uma em telas estreitas). Os blocos são os
 * que já existem e mantêm as regras atuais de quem vê e quem edita; Tarefas e Compromissos (#89)
 * aparecem com "Tarefas e Agenda"; o Histórico de visitas (#51), com "Ver as próprias visitas".
 */
export function ClientOverviewTab({ client, slug }: { client: ClientProfileDto; slug: string }) {
    const { can } = usePermissions()
    const optOut = Boolean(client.optOut)
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-4">
                {client.optOut && <OptOutNotice motivo={client.optOut.motivo} />}
                <ClientDataCard client={client} />
                <ClientCustomFieldsSection campos={client.campos} lockedSource={client.externo?.fonte ?? null} emptyLabel="Não informado" />
                <ClientSourcePanels clientId={client.id} />
            </div>
            <div className="space-y-4">
                {can("agenda.own") && (
                    <>
                        <div className="rounded-xl border p-4">
                            <ClientTasksSection slug={slug} client={{ id: client.id, nome: client.razaoSocial }} leadId={client.lead?.id ?? null} />
                        </div>
                        <div className="rounded-xl border p-4">
                            <ClientAppointmentsSection slug={slug} client={{ id: client.id, nome: client.razaoSocial }} leadId={client.lead?.id ?? null} />
                        </div>
                    </>
                )}
                {can("visits.view") && (
                    <div className="rounded-xl border p-4">
                        <ClientVisitsSection client={{ id: client.id, nome: client.razaoSocial }} />
                    </div>
                )}
                {can("conversations.view") && (
                    <ConversationPreviewCard
                        slug={slug}
                        preview={client.conversa}
                        contactName={client.razaoSocial}
                        optOut={optOut}
                        startAction={can("conversations.send_template") && !optOut ? <ClientStartConversationButton client={client} /> : null}
                    />
                )}
                <div className="rounded-xl border p-4">
                    <ContactsSection clientId={client.id} clientName={client.razaoSocial} clientOptOut={optOut} contacts={client.contatos} canEdit={can("clients.edit")} />
                </div>
                <ClientPortfolioHistory periods={client.carteiraHistorico ?? []} className="rounded-xl border p-4" />
                <div className="rounded-xl border p-4">
                    <MemoriesSection clientId={client.id} memories={client.memorias} canEdit={can("clients.memories")} />
                </div>
                <ClientAgentMemories clientId={client.id} className="rounded-xl border p-4" />
            </div>
        </div>
    )
}
