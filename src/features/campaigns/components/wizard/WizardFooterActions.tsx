"use client"

import { Button } from "@/components/zaturno/button"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import type { CampaignDetailDto } from "../../types"
import { useCampaignAction } from "../../hooks/useCampaignActions"
import type { CampaignWizardState } from "../../hooks/useCampaignWizard"
import type { SubmitBlocker } from "./ConfirmStep"

interface WizardFooterActionsProps {
    wizard: CampaignWizardState
    campaign: CampaignDetailDto | null
    blockers: readonly SubmitBlocker[]
    /** Submeter (com o aviso de alertas antes, quando houver). */
    onSubmit: () => void
}

/**
 * Ações do rodapé do assistente conforme o modo: rascunho (salvar e submeter), em aprovação (#293: salvar
 * alterações sem sair da aprovação ou retirar), alteração em andamento (#293: só enviar a alteração para
 * aprovação, sem rascunho) e leitura (só navegar).
 */
export function WizardFooterActions({ wizard, campaign, blockers, onSubmit }: WizardFooterActionsProps) {
    const { can } = usePermissions()
    const withdraw = useCampaignAction()
    const last = wizard.stepIndex === wizard.steps.length - 1
    const busy = wizard.saving || wizard.submitting || wizard.sendingChange || withdraw.isPending
    const awaiting = campaign?.status === "aguardando_aprovacao"
    const blocked = blockers.length > 0

    const back = wizard.stepIndex > 0 && (
        <Button iconBefore="chevron-left" onClick={wizard.back}>
            Etapa anterior
        </Button>
    )
    const next = !last && (
        <Button appearance="primary" iconAfter="chevron-right" onClick={wizard.next} className="min-w-32">
            Próximo
        </Button>
    )

    if (wizard.mode === "alteracao") {
        const reason = !wizard.changes.length ? "Altere ao menos um campo para enviar a alteração." : blockers[0]?.message
        return (
            <>
                {back}
                {next}
                {last && (
                    <Button appearance="primary" iconBefore="send" isLoading={wizard.sendingChange} loadingLabel="Enviando" onClick={wizard.sendChange} disabled={busy || blocked || !wizard.changes.length} title={reason} className="min-w-52">
                        Enviar alteração para aprovação
                    </Button>
                )}
            </>
        )
    }

    if (wizard.mode === "completo" && awaiting && campaign) {
        return (
            <>
                {back}
                {can("campaigns.submit") && (
                    <Button iconBefore="undo-2" isLoading={withdraw.isPending} loadingLabel="Retirando" disabled={busy} onClick={() => withdraw.mutate({ id: campaign.id, action: "withdraw" })}>
                        Retirar da aprovação
                    </Button>
                )}
                <Button appearance={last ? "primary" : "default"} iconBefore="save" isLoading={wizard.saving} loadingLabel="Salvando" onClick={() => void wizard.saveDraft()} disabled={busy || blocked} title={blockers[0]?.message}>
                    Salvar alterações
                </Button>
                {next}
            </>
        )
    }

    return (
        <>
            {back}
            {wizard.mode === "completo" && (
                <Button iconBefore="save" isLoading={wizard.saving} loadingLabel="Salvando" onClick={() => void wizard.saveDraft()} disabled={busy && !wizard.saving}>
                    Salvar rascunho
                </Button>
            )}
            {next}
            {last && wizard.mode === "completo" && can("campaigns.submit") && campaign?.status !== "agendada" && (
                <Button appearance="primary" iconBefore="send" isLoading={wizard.submitting} loadingLabel="Submetendo" onClick={onSubmit} disabled={(busy && !wizard.submitting) || blocked} title={blockers[0]?.message} className="min-w-44">
                    Submeter para aprovação
                </Button>
            )}
        </>
    )
}
