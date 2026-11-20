"use client"

import { HandHelping } from "lucide-react"
import { useRequestClient } from "../../hooks/usePortfolioRequests"
import { ReasonDialog } from "../ReasonDialog"

/** "Pedir para minha carteira" (issue #88): motivo obrigatório; o gerente da filial do cliente decide. */
export function RequestClientDialog({ client, onOpenChange }: { client: { id: string; nome: string; donoNome?: string | null } | null; onOpenChange: (open: boolean) => void }) {
    const request = useRequestClient()
    return (
        <ReasonDialog
            open={client !== null}
            onOpenChange={onOpenChange}
            icon={<HandHelping className="h-5 w-5 text-primary" aria-hidden />}
            title="Pedir para minha carteira"
            description={
                client?.donoNome
                    ? `${client.nome} é de ${client.donoNome}, que será avisado. O gerente da filial do cliente aprova ou recusa.`
                    : `O gerente da filial de ${client?.nome ?? "o cliente"} aprova ou recusa o pedido.`
            }
            placeholder="Ex.: já atendo o grupo deste cliente em Toledo"
            confirmLabel="Enviar pedido"
            pending={request.isPending}
            onSubmit={async (motivo) => Boolean(client && (await request.mutateAsync({ clientId: client.id, motivo }).catch(() => null)))}
        />
    )
}
