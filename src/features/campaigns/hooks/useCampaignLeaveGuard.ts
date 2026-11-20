"use client"

import { useCallback, useState } from "react"
import { useWatch } from "react-hook-form"
import { useUnsavedChangesGuard } from "@/features/layout/hooks/useUnsavedChangesGuard"
import type { CampaignWizardState } from "./useCampaignWizard"

/** Mesmo mínimo do schema da campanha. */
export const CAMPAIGN_NAME_MIN = 3

export const isCampaignNameShort = (nome: string | undefined) => (nome ?? "").trim().length < CAMPAIGN_NAME_MIN

/**
 * Aviso de alterações não salvas do assistente de campanha: "Salvar rascunho e sair" grava o
 * rascunho mesmo com etapas pendentes. Sem nome válido quando o aviso abre, o aviso pede o nome e
 * só salva com ao menos 3 caracteres. Erro em outro campo fecha o aviso e leva à etapa com o erro
 * (`onInvalid` do assistente). Trocar de etapa não passa por aqui.
 */
export function useCampaignLeaveGuard(wizard: CampaignWizardState, enabled: boolean) {
    const { form, saveDraft } = wizard
    const nome = useWatch({ control: form.control, name: "nome" })
    const onDiscard = useCallback(() => form.reset(), [form])
    const onSave = useCallback(() => saveDraft(true), [saveDraft])
    const leave = useUnsavedChangesGuard({ dirty: form.formState.isDirty, enabled, onDiscard, onSave })
    const [wasOpen, setWasOpen] = useState(false)
    const [askName, setAskName] = useState(false)
    if (leave.dialog.open !== wasOpen) {
        setWasOpen(leave.dialog.open)
        if (leave.dialog.open) setAskName(isCampaignNameShort(nome))
    }
    return {
        dialog: leave.dialog,
        askName,
        saveDisabled: askName && isCampaignNameShort(nome),
    }
}
