import { Building2, Home, Mail, MapPin, UserCheck } from "lucide-react"
import { ClientHighlights } from "@/features/custom-fields/components/client/ClientHighlights"
import { formatAddress } from "../../utils/address"
import type { ClientProfileDto } from "../../types"
import { PurchaseStatusBadge } from "../PurchaseStatusBadge"
import { PurchaseTags } from "../PurchaseTags"
import { clientSellerLabel } from "../../utils/client-bolsao"
import { ClientClassificadorFacts } from "@/features/classificador/components/client/ClientClassificadorFacts"
import { ClientImportanceFacts } from "@/features/client-importance/components/ClientImportanceFacts"

/**
 * Linha de dados principais (filial, cidade/UF, vendedor, e-mail e endereço) e, abaixo, a situação
 * de compra, as tags de perfil, os campos personalizados marcados como destaque e a Importância com o
 * faturamento de 12 meses.
 */
export function ClientKeyFacts({ client }: { client: ClientProfileDto }) {
    return (
        <div className="space-y-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                {client.filialId && (
                    <span className="flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" aria-hidden /> {client.filialNome ?? "—"}
                    </span>
                )}
                <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden /> {[client.cidade, client.uf].filter(Boolean).join(" / ") || "—"}
                </span>
                <span className="flex items-center gap-1">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden /> {clientSellerLabel(client)}
                </span>
                {client.email && (
                    <a href={`mailto:${client.email}`} className="flex items-center gap-1 hover:text-foreground hover:underline">
                        <Mail className="h-3.5 w-3.5" aria-hidden /> {client.email}
                    </a>
                )}
                {client.endereco && (
                    <span className="flex items-center gap-1">
                        <Home className="h-3.5 w-3.5" aria-hidden /> {formatAddress(client.endereco)}
                    </span>
                )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
                {(client.externo || client.situacaoCompra.status !== "sem_compra") && <PurchaseStatusBadge situacao={client.situacaoCompra} ultimaCompraEm={client.ultimaCompraEm} />}
                <PurchaseTags tags={client.tags} />
                <ClientHighlights campos={client.campos} />
            </div>
            <ClientImportanceFacts importancia={client.importancia} ultimaCompraEm={client.ultimaCompraEm} />
            <ClientClassificadorFacts clientId={client.id} clientName={client.razaoSocial} />
        </div>
    )
}
