"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { formatAddress } from "../../utils/address"
import { clientSellerLabel } from "../../utils/client-bolsao"
import { formatDocument } from "../../utils/document"
import type { ClientProfileDto } from "../../types"
import { ClientBranchButton } from "../ClientBranchField"
import { ClientHistoryDialog } from "../ClientHistoryDialog"

const EMPTY = "Não informado"

/**
 * Card "Dados do cliente" da Visão geral: o cadastro (campo vazio = "Não informado"; o vendedor segue
 * `clientSellerLabel`, igual ao cabeçalho: sem vendedor = "Bolsão") e as ações
 * discretas de histórico de alterações e troca de filial (com as regras atuais de quem pode).
 */
export function ClientDataCard({ client }: { client: ClientProfileDto }) {
    const [historyOpen, setHistoryOpen] = useState(false)
    const rows: Array<[string, string | null]> = [
        ["Razão social", client.razaoSocial],
        ["Nome fantasia", client.nomeFantasia],
        [client.tipoPessoa === "pf" ? "CPF" : "CNPJ", client.documento ? formatDocument(client.documento) : null],
        ...(client.filialId ? ([["Filial", client.filialNome]] as Array<[string, string | null]>) : []),
        ["Cidade / UF", [client.cidade, client.uf].filter(Boolean).join(" / ") || null],
        ["Endereço", client.endereco ? formatAddress(client.endereco) : null],
        ["E-mail", client.email],
        ["Vendedor", clientSellerLabel(client)],
    ]

    return (
        <section className="rounded-xl border p-4" aria-labelledby="client-data-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="client-data-title" className="text-sm font-semibold">
                    Dados do cliente
                </h2>
                <div className="flex flex-wrap gap-1">
                    <ClientBranchButton client={client} className="h-7 px-2 text-xs" />
                    <Button size="sm" appearance="subtle" iconBefore="rotate-ccw-clock" className="h-7 px-2 text-xs" onClick={() => setHistoryOpen(true)}>
                        Histórico de alterações
                    </Button>
                </div>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2">
                {rows.map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-muted/50 px-2.5 py-2">
                        <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</dt>
                        <dd className={value ? "break-words text-sm font-medium" : "text-sm text-muted-foreground"}>{value || EMPTY}</dd>
                    </div>
                ))}
            </dl>
            <ClientHistoryDialog clientId={client.id} clientName={client.razaoSocial} open={historyOpen} onOpenChange={setHistoryOpen} />
        </section>
    )
}
