"use client"

import { useState } from "react"
import { useSearchParams } from "next/navigation"
import { AnimatePresence } from "framer-motion"
import { Plus, Smartphone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { guideTarget } from "@/features/guides/catalog/targets"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useSetWhatsAppWebInstanceActive, useWhatsAppWebInstanceAction, useWhatsAppWebInstances, useWhatsAppWebRealtime } from "../../../hooks/useWhatsAppWebInstances"
import { ConfirmInstanceActionDialog, type ConfirmableAction } from "./ConfirmInstanceActionDialog"
import { InstanceCard } from "./InstanceCard"
import { InstanceDetailsDialog } from "./InstanceDetailsDialog"
import type { InstanceMenuAction } from "./InstanceActionsMenu"
import { InstanceUsage } from "./InstanceUsage"
import { RenameInstanceDialog } from "./RenameInstanceDialog"
import { WhatsAppWebUnavailable } from "./WhatsAppWebUnavailable"
import { CreateInstanceWizard } from "./wizard/CreateInstanceWizard"
import { instanceLimitReached } from "./instance-usage"

type Pending = { action: ConfirmableAction; instance: WhatsAppWebInstanceDto }
const SERVER_ACTION = { reiniciar: "restart", desconectar: "logout", excluir: "delete" } as const

/**
 * Aba "WhatsApp Web" (ZC-47): as instâncias da empresa, conectadas por QR code ou código de pareamento, com o contador
 * do plano, os estados (carregando, vazio, erro, servidor indisponível), as ações com confirmação e o assistente de
 * criação. `?instancia=` abre a instância (atalho "Reconectar" do Atendimento). R3: mesmas chaves dos números da Meta.
 */
export function WhatsAppWebTab() {
    const { can } = usePermissions()
    const canEdit = can("settings.whatsapp.edit")
    const canSelect = can("settings.whatsapp.select")
    const query = useWhatsAppWebInstances()
    useWhatsAppWebRealtime()
    const setActive = useSetWhatsAppWebInstanceActive()
    const action = useWhatsAppWebInstanceAction()
    const searchParams = useSearchParams()
    const target = searchParams?.get("instancia") ?? null
    const [wizard, setWizard] = useState<{ open: boolean; instance: WhatsAppWebInstanceDto | null }>({ open: false, instance: null })
    const [details, setDetails] = useState<string | null>(null)
    const [renaming, setRenaming] = useState<WhatsAppWebInstanceDto | null>(null)
    const [pending, setPending] = useState<Pending | null>(null)
    const [handledTarget, setHandledTarget] = useState<string | null>(null)

    const instances = query.data?.instances ?? []
    const available = query.data?.disponivel ?? false

    // `?instancia=` (atalho "Reconectar"): aplicado uma vez por id, assim que a lista chega (ajuste de estado no render).
    if (target && target !== handledTarget && query.data) {
        const found = query.data.instances.find((item) => item.id === target)
        setHandledTarget(target)
        if (found && found.state !== "connected" && canEdit && query.data.disponivel && found.ativo) setWizard({ open: true, instance: found })
        else if (found) setDetails(found.id)
    }

    if (query.isLoading) {
        return (
            <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
        )
    }
    if (query.isError || !query.data) {
        return <ErrorState title="Não foi possível carregar as instâncias de WhatsApp Web" description={apiErrorMessage(query.error, "Verifique a conexão e tente novamente.")} onRetry={() => void query.refetch()} />
    }

    const atLimit = instanceLimitReached(query.data.uso.item)
    const onMenu = (instance: WhatsAppWebInstanceDto, menu: InstanceMenuAction) => {
        if (menu === "conectar") return setWizard({ open: true, instance })
        if (menu === "detalhes" || menu === "sincronizar") return setDetails(instance.id)
        if (menu === "renomear") return setRenaming(instance)
        setPending({ action: menu, instance })
    }
    const toggle = (instance: WhatsAppWebInstanceDto, ativo: boolean) => (ativo ? setActive.mutate({ instance, ativo }) : setPending({ action: "desativar", instance }))
    const confirm = () => {
        if (!pending) return
        const { action: chosen, instance } = pending
        if (chosen === "desativar") {
            setActive.mutate({ instance, ativo: false })
            return setPending(null)
        }
        action.mutate({ instance, action: SERVER_ACTION[chosen] }, { onSettled: () => setPending(null) })
    }

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-xs text-muted-foreground">
                        Conecte celulares da empresa pelo WhatsApp Web. Cada instância vira um número de envio do Atendimento, do Agente Atendente, do resumo matinal, do lembrete de
                        visita, das propostas e das cotações. Campanhas só saem pela Meta API.
                    </p>
                    <InstanceUsage usage={query.data.uso} />
                </div>
                {canEdit && (
                    <Button size="sm" onClick={() => setWizard({ open: true, instance: null })} disabled={!available} title={atLimit ? "O plano da empresa chegou ao limite de instâncias" : undefined} {...guideTarget("whatsapp.web.criar")}>
                        <Plus className="h-3.5 w-3.5" aria-hidden /> Nova instância
                    </Button>
                )}
            </div>
            {!available && <WhatsAppWebUnavailable onRetry={() => void query.refetch()} retrying={query.isFetching} />}
            {instances.length === 0 ? (
                <EmptyState
                    icon={Smartphone}
                    title="Nenhuma instância de WhatsApp Web"
                    description={canEdit ? "Crie uma instância e conecte o celular da empresa por QR code ou código de pareamento." : "A empresa ainda não tem instâncias de WhatsApp Web. Peça a quem administra o CRM para criá-las."}
                    className="py-8"
                />
            ) : (
                <div className="space-y-2">
                    <AnimatePresence initial={false}>
                        {instances.map((instance) => (
                            <InstanceCard
                                key={instance.id}
                                instance={instance}
                                canEdit={canEdit}
                                canSelect={canSelect}
                                available={available}
                                toggling={setActive.isPending}
                                highlighted={instance.id === target}
                                onToggle={(ativo) => toggle(instance, ativo)}
                                onAction={(menu) => onMenu(instance, menu)}
                            />
                        ))}
                    </AnimatePresence>
                </div>
            )}
            {!canSelect && instances.length > 0 && <p className="text-xs text-muted-foreground">Você pode ver, mas não ativar ou desativar as instâncias.</p>}
            {!canEdit && <p className="text-xs text-muted-foreground">Você pode ver, mas não criar nem alterar as instâncias.</p>}

            <CreateInstanceWizard open={wizard.open} instance={wizard.instance} onOpenChange={(open) => !open && setWizard({ open: false, instance: null })} />
            <InstanceDetailsDialog instance={instances.find((item) => item.id === details) ?? null} canEdit={canEdit} available={available} onClose={() => setDetails(null)} />
            <RenameInstanceDialog instance={renaming} onClose={() => setRenaming(null)} />
            <ConfirmInstanceActionDialog action={pending?.action ?? null} instance={pending?.instance ?? null} pending={action.isPending} onCancel={() => setPending(null)} onConfirm={confirm} />
        </div>
    )
}
