"use client"

import { UserPlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ClientSearchPicker } from "@/features/clients/components/picker/ClientSearchPicker"
import type { ClientListItemDto } from "@/features/clients/types"

interface NewLeadClientPickerProps {
    /** Clientes que já têm lead em andamento no quadro carregado. */
    inFunnel: ReadonlySet<string>
    pending: boolean
    canCreateClient: boolean
    onPick: (client: ClientListItemDto) => void
    onCreateClient: () => void
}

const blockedReason = (client: ClientListItemDto, inFunnel: ReadonlySet<string>) => (inFunnel.has(client.id) ? "Já no funil" : client.optOut ? "Opt-out" : null)

/** Busca na base de clientes da empresa (no escopo do usuário) para criar o lead do cliente. */
export function NewLeadClientPicker({ inFunnel, pending, canCreateClient, onPick, onCreateClient }: NewLeadClientPickerProps) {
    return (
        <div className="space-y-3">
            <ClientSearchPicker
                onPick={onPick}
                pending={pending}
                isDisabled={(client) => blockedReason(client, inFunnel) !== null}
                trailing={(client) => blockedReason(client, inFunnel) ?? "Criar lead"}
                emptyText="Nenhum cliente encontrado. Cadastre um cliente novo ou crie um lead temporário."
            />
            {canCreateClient && (
                <Button type="button" variant="outline" onClick={onCreateClient} disabled={pending}>
                    <UserPlus aria-hidden /> Cadastrar cliente novo
                </Button>
            )}
        </div>
    )
}
