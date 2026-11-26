"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { AiApiKeyDto } from "../../api-keys"

/**
 * Texto da confirmação (portado do Opex, sem a chave principal): a única chave deixa o provedor no
 * `.env` ou "Não configurado"; outra em uso sai do rodízio; fora de uso só tem o segredo apagado.
 */
export function removeApiKeyMessage(apiKey: AiApiKeyDto, providerName: string, isOnlyKey: boolean): string {
    const history = "O consumo já registrado com esta chave continua no filtro \"Chaves removidas\"."
    if (isOnlyKey) return `É a única chave do ${providerName}: sem ela, o provedor volta à chave do .env (se houver) ou fica "Não configurado". O segredo é apagado e não dá para desfazer.`
    if (apiKey.active) return `A chave sai do rodízio e o segredo é apagado; as outras chaves em uso continuam atendendo o ${providerName}. ${history}`
    return `O segredo é apagado e não dá para desfazer. ${history}`
}

interface RemoveApiKeyDialogProps {
    providerName: string
    apiKey: AiApiKeyDto | null
    isOnlyKey: boolean
    onOpenChange: (open: boolean) => void
    onConfirm: (apiKey: AiApiKeyDto) => Promise<unknown>
}

export function RemoveApiKeyDialog({ providerName, apiKey, isOnlyKey, onOpenChange, onConfirm }: RemoveApiKeyDialogProps) {
    return (
        <ConfirmDialog
            open={apiKey !== null}
            onOpenChange={onOpenChange}
            title={`Remover a chave “${apiKey?.name ?? ""}”?`}
            description={apiKey ? removeApiKeyMessage(apiKey, providerName, isOnlyKey) : ""}
            confirmLabel="Remover chave"
            onConfirm={async () => {
                if (apiKey) await onConfirm(apiKey)
                onOpenChange(false)
            }}
        />
    )
}
