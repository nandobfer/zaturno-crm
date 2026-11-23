"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import type { BillingDataDto } from "../types"
import { BillingDataDialog } from "./BillingDataDialog"

/** "Dados de cobrança" no Meu plano (ZC-23, §8.6): editáveis por quem gerencia o plano; editar atualiza o cliente no gateway. */
export function BillingDataCard({ data, canManage }: { data: BillingDataDto | null; canManage: boolean }) {
    const [open, setOpen] = useState(false)
    return (
        <Card
            title="Dados de cobrança"
            headingLevel={2}
            description="A empresa é a cliente da assinatura."
            footer={
                canManage ? (
                    <Button onClick={() => setOpen(true)}>{data ? "Editar dados de cobrança" : "Informar dados de cobrança"}</Button>
                ) : undefined
            }
            data-testid="billing-data"
        >
            {data ? (
                <dl className="grid gap-150 sm:grid-cols-2">
                    {[
                        ["Razão social", data.razaoSocial],
                        ["CNPJ", data.cnpj],
                        ["E-mail de cobrança", data.email],
                        ["Celular", data.celular],
                    ].map(([label, value]) => (
                        <div key={label} className="flex flex-col gap-025">
                            <dt className="text-body-small text-subtle">{label}</dt>
                            <dd className="text-body text-default">{value}</dd>
                        </div>
                    ))}
                </dl>
            ) : (
                <p className="text-body text-subtle">Ainda não informados. São pedidos na primeira assinatura ou compra de vagas.</p>
            )}
            {canManage && <BillingDataDialog open={open} onOpenChange={setOpen} initial={data} />}
        </Card>
    )
}
