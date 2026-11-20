"use client"

import type { PermissionKey } from "@/lib/permissions/catalog"
import type { ConnectorCapability } from "@/features/data-sources/constants"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useSourceStatus } from "../../hooks/useSourceStatus"
import { ClientCreditCard } from "./ClientCreditCard"
import { ClientFleetCard } from "./ClientFleetCard"
import { ClientPurchasesCard } from "./ClientPurchasesCard"
import { SourceStatusNotice } from "./SourceStatusNotice"

const PERMISSION = { compras: "clients.purchases.view", credito: "clients.credit.view", frota: "clients.view" } as const satisfies Record<ConnectorCapability, PermissionKey>
const CARD = { compras: ClientPurchasesCard, credito: ClientCreditCard, frota: ClientFleetCard } satisfies Record<ConnectorCapability, unknown>

/**
 * Painéis da fonte na ficha do cliente (ADR 0002), lidos na hora pelo conector da fonte dona dos
 * clientes: histórico de compras (`clients.purchases.view`), crédito (`clients.credit.view`) e frota
 * (`clients.view`, quem vê a ficha). Só os painéis que a empresa ligou, na ordem dela (Configurações ›
 * Ficha do cliente); empresa sem fonte com painéis não vê nada.
 */
export function ClientSourcePanels({ clientId }: { clientId: string }) {
    const { can } = usePermissions()
    const { data: status } = useSourceStatus()
    if (!status?.ativo || !status.fonte || !status.legenda) return null
    const visible = status.paineis.filter((painel) => can(PERMISSION[painel]))
    if (visible.length === 0) return null
    const props = { clientId, fonte: status.fonte, legenda: status.legenda }
    return (
        <div className="space-y-4">
            <SourceStatusNotice />
            {visible.map((painel) => {
                const Card = CARD[painel]
                return <Card key={painel} {...props} />
            })}
        </div>
    )
}
