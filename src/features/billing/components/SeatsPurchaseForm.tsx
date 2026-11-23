"use client"

import { useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { TextField } from "@/components/zaturno/text-field"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { useSeatsPurchase } from "../hooks/useSeatsPurchase"
import type { BillingDataDto } from "../types"
import { formatCents } from "../utils/format"
import { BillingDataDialog } from "./BillingDataDialog"

interface SeatsPurchaseFormProps {
    /** Preço por vaga do plano em vigor (R$/mês). */
    precoVaga: number
    billingData: BillingDataDto | null
}

/** Preço por vaga, quantidade (mínimo 1, sem teto), total mensal animado e "Contratar vagas" (ZC-23, §7.5). */
export function SeatsPurchaseForm({ precoVaga, billingData }: SeatsPurchaseFormProps) {
    const [texto, setTexto] = useState("1")
    const quantidade = texto === "" ? 0 : Number(texto)
    const precoCentavos = Math.round(precoVaga * 100)
    const purchase = useSeatsPurchase(precoCentavos)
    const valid = Number.isInteger(quantidade) && quantidade >= 1
    const { step } = purchase
    return (
        <div className="flex flex-col gap-200" data-testid="seats-purchase">
            <p className="text-body-small text-subtle">Vaga adicional: {formatCents(precoCentavos)} por usuário/mês</p>
            <div className="grid gap-200 sm:grid-cols-2 sm:items-end">
                <TextField
                    id="seats-quantity"
                    label="Quantidade de vagas"
                    inputMode="numeric"
                    autoComplete="off"
                    value={texto}
                    error={valid ? undefined : "Compre ao menos 1 vaga"}
                    onChange={(event) => setTexto(event.target.value.replace(/\D+/g, "").replace(/^0+(?=\d)/, ""))}
                />
                <div className="flex flex-col gap-025">
                    <span className="text-body-small text-subtle">Total mensal</span>
                    <AnimatedNumber value={valid ? quantidade * precoCentavos : 0} formatter={(value) => formatCents(Math.round(value))} className="text-heading-medium text-default" />
                </div>
            </div>
            <div>
                <Button
                    appearance="primary"
                    disabled={!valid}
                    isLoading={purchase.pending}
                    onClick={() => void purchase.buy(quantidade)}
                >
                    Contratar vagas
                </Button>
            </div>
            <BillingDataDialog
                open={step.kind === "dados"}
                onOpenChange={(open) => !open && purchase.closeIf("dados")}
                initial={billingData}
                description="Antes de contratar, informe os dados de cobrança da empresa. O e-mail recebe o código de acesso ao portal de pagamento."
                onSaved={() => {
                    if (step.kind === "dados") void purchase.buy(step.quantidade)
                }}
            />
            <ConfirmDialog
                open={step.kind === "preco"}
                onOpenChange={(open) => !open && purchase.closeIf("preco")}
                appearance="primary"
                title="O preço mudou"
                description={step.kind === "preco" ? `${step.mensagem} Deseja continuar com o novo preço?` : ""}
                confirmLabel="Continuar"
                onConfirm={async () => {
                    if (step.kind === "preco") await purchase.buy(step.quantidade, step.precoCentavos)
                }}
            />
        </div>
    )
}
