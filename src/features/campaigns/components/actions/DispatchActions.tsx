"use client"

import { useState, type ReactElement } from "react"
import { CheckCheck, OctagonX, Pause, Play, RotateCw } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { ActionMenu } from "@/components/zaturno/action-menu"
import { Button, IconButton } from "@/components/zaturno/button"
import { Tooltip } from "@/components/zaturno/tooltip"
import { IconAction } from "@/components/crm/icon-action"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { cn } from "@/lib/utils"
import type { CampaignStatus } from "../../constants"
import { useDispatchAction } from "../../hooks/useCampaignDispatch"
import type { DispatchAction } from "../../utils/lifecycle"
import { AbortCampaignDialog } from "./AbortCampaignDialog"
import { DispatchConfirmDialog } from "./DispatchConfirmDialog"

interface DispatchActionDef {
    id: DispatchAction
    label: string
    icon: LucideIcon
    destructive?: boolean
    /** Ação principal do status: no card, é a única com texto. */
    primary?: boolean
}

const START: DispatchActionDef = { id: "start", label: "Iniciar agora", icon: Play, primary: true }
const PAUSE: DispatchActionDef = { id: "pause", label: "Pausar", icon: Pause }
const RESUME: DispatchActionDef = { id: "resume", label: "Retomar", icon: RotateCw, primary: true }
const COMPLETE: DispatchActionDef = { id: "complete", label: "Concluir envios", icon: CheckCheck }
const ABORT: DispatchActionDef = { id: "abort", label: "Abortar", icon: OctagonX, destructive: true }

const BY_STATUS: Partial<Record<CampaignStatus, DispatchActionDef[]>> = {
    agendada: [START, PAUSE, ABORT],
    em_disparo: [PAUSE, COMPLETE, ABORT],
    pausada: [RESUME, COMPLETE, ABORT],
}

export function dispatchActionsFor(status: CampaignStatus): DispatchActionDef[] {
    return BY_STATUS[status] ?? []
}

/** Ações que começam envios: bloqueadas com o período ou a oferta vencidos. */
const STARTS_SENDING: readonly DispatchAction[] = ["start", "resume"]
const BLOCKED = "cursor-not-allowed opacity-50"

/** Ação bloqueada continua focável (`aria-disabled`) para a dica explicar o motivo. */
function BlockedHint({ reason, children }: { reason: string | null; children: ReactElement }) {
    if (!reason) return children
    return (
        <Tooltip content={reason} delay={200}>
            {children}
        </Tooltip>
    )
}

interface DispatchActionsProps {
    id: string
    status: CampaignStatus
    codigo: string
    /** Aprovada, com público congelado (sem isso, nada a controlar). */
    publicada: boolean
    /**
     * `buttons` (cabeçalho do detalhe): todas com texto. `card`: ícones com dica, a ação principal do
     * status com texto e Abortar no menu "Mais ações".
     */
    variant?: "buttons" | "card"
    /** Período ou oferta vencidos (`dispatchExpiredReason`): bloqueia Iniciar agora e Retomar. */
    expiredReason?: string | null
    className?: string
}

/**
 * Controles do disparo pelo WhatsApp: iniciar agora, pausar, retomar, concluir e abortar, por
 * status e permissão (`campaigns.dispatch`; abortar exige `campaigns.abort`). Toda ação pede
 * confirmação; abortar exige digitar "ABORTAR". Resposta otimista com reversão em falha.
 */
export function DispatchActions({ id, status, codigo, publicada, variant = "buttons", expiredReason = null, className }: DispatchActionsProps) {
    const { can } = usePermissions()
    const mutation = useDispatchAction()
    const [confirming, setConfirming] = useState<DispatchAction | null>(null)
    const actions = dispatchActionsFor(status).filter((action) => can(action.id === "abort" ? "campaigns.abort" : "campaigns.dispatch"))
    if (!publicada || !actions.length) return null
    const run = (action: DispatchAction) => {
        setConfirming(null)
        mutation.mutate({ id, action })
    }
    const pendingOn = (action: DispatchAction) => mutation.isPending && mutation.variables?.action === action
    const blockedOn = (action: DispatchAction) => (STARTS_SENDING.includes(action) ? expiredReason : null)

    const dialogs = (
        <>
            <DispatchConfirmDialog action={confirming === "abort" ? null : confirming} codigo={codigo} onCancel={() => setConfirming(null)} onConfirm={run} />
            <AbortCampaignDialog open={confirming === "abort"} onOpenChange={(open) => !open && setConfirming(null)} codigo={codigo} onConfirm={() => run("abort")} />
        </>
    )

    if (variant === "card") {
        const primary = actions.find((action) => action.primary)
        const icons = actions.filter((action) => !action.primary && action.id !== "abort")
        const abort = actions.find((action) => action.id === "abort")
        return (
            <div className={cn("flex items-center gap-050", className)} data-testid="dispatch-actions">
                {icons.map(({ id: action, label, icon }) => (
                    <IconAction key={action} icon={icon} label={label} busy={pendingOn(action)} disabledReason={mutation.isPending && !pendingOn(action) ? "Aguarde a ação em andamento." : null} onClick={() => setConfirming(action)} />
                ))}
                {abort && (
                    // O clique no menu (no portal, mas dentro da árvore do React) não abre o card.
                    <span className="inline-flex" onClick={(event) => event.stopPropagation()}>
                        <ActionMenu
                            label="Mais ações"
                            trigger={<IconButton icon="ellipsis" label="Mais ações" size="sm" />}
                            items={[{ label: "Abortar campanha", icon: OctagonX, isDanger: true, disabled: mutation.isPending, onSelect: () => setConfirming("abort") }]}
                        />
                    </span>
                )}
                {primary && (
                    <BlockedHint reason={blockedOn(primary.id)}>
                        <Button
                            appearance="primary"
                            size="sm"
                            iconBefore={primary.icon}
                            isLoading={pendingOn(primary.id)}
                            loadingLabel={primary.label}
                            disabled={mutation.isPending && !pendingOn(primary.id)}
                            aria-disabled={Boolean(blockedOn(primary.id)) || undefined}
                            className={cn("ml-050", blockedOn(primary.id) && BLOCKED)}
                            onClick={(event) => {
                                event.stopPropagation()
                                if (!blockedOn(primary.id)) setConfirming(primary.id)
                            }}
                        >
                            {primary.label}
                        </Button>
                    </BlockedHint>
                )}
                {dialogs}
            </div>
        )
    }

    return (
        <div className={cn("flex flex-wrap items-center gap-075", className)} data-testid="dispatch-actions">
            {actions.map(({ id: action, label, icon, destructive }) => (
                <BlockedHint key={action} reason={blockedOn(action)}>
                    <Button
                        appearance={destructive ? "danger-subtle" : "default"}
                        size="sm"
                        iconBefore={icon}
                        isLoading={pendingOn(action)}
                        loadingLabel={label}
                        disabled={mutation.isPending && !pendingOn(action)}
                        aria-disabled={Boolean(blockedOn(action)) || undefined}
                        className={cn(blockedOn(action) && BLOCKED)}
                        onClick={() => !blockedOn(action) && setConfirming(action)}
                    >
                        {label}
                    </Button>
                </BlockedHint>
            ))}
            {dialogs}
        </div>
    )
}
