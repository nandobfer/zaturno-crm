"use client"

import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import type { useSubscribeFlow } from "../hooks/useSubscribeFlow"
import type { BillingStateDto } from "../types"
import { formatBillingDate } from "../utils/format"
import { BillingDataDialog } from "./BillingDataDialog"
import { PlanCycleDialog } from "./PlanCycleDialog"

type Flow = ReturnType<typeof useSubscribeFlow>

const CYCLE_TEXT = { mensal: "mensal", anual: "anual" } as const

/** Diálogos do fluxo de assinatura (ciclo, dados de cobrança, preço mudou, troca no mesmo ciclo e troca de ciclo). */
export function SubscribeFlowDialogs({ flow, billing }: { flow: Flow; billing: BillingStateDto | undefined }) {
    const { step } = flow
    const closer = (kind: Parameters<Flow["closeIf"]>[0]) => (open: boolean) => {
        if (!open) flow.closeIf(kind)
    }
    return (
        <>
            {step.kind === "ciclo" && <PlanCycleDialog plan={step.plan} open onOpenChange={closer("ciclo")} pending={flow.pending} onChoose={(ciclo) => flow.chooseCycle(step.plan, ciclo)} />}
            <BillingDataDialog
                open={step.kind === "dados"}
                onOpenChange={closer("dados")}
                initial={billing?.dadosCobranca ?? null}
                description="Antes de assinar, informe os dados de cobrança da empresa. O e-mail recebe o código de acesso ao portal de pagamento."
                onSaved={() => {
                    if (step.kind === "dados") void flow.continueCheckout(step.plan, step.ciclo)
                }}
            />
            <ConfirmDialog
                open={step.kind === "preco"}
                onOpenChange={closer("preco")}
                appearance="primary"
                title="O preço mudou"
                description={step.kind === "preco" ? `${step.mensagem} Deseja continuar com o novo preço?` : ""}
                confirmLabel="Continuar"
                onConfirm={async () => {
                    if (step.kind === "preco") await flow.continueCheckout(step.plan, step.ciclo, step.precoCentavos)
                }}
            />
            <ConfirmDialog
                open={step.kind === "troca_mesmo_ciclo"}
                onOpenChange={closer("troca_mesmo_ciclo")}
                appearance="primary"
                title={step.kind === "troca_mesmo_ciclo" ? `Trocar para o plano ${step.plan.nome}?` : "Trocar de plano?"}
                description={
                    step.kind === "troca_mesmo_ciclo"
                        ? `A troca para o plano ${step.plan.nome} vale a partir da próxima cobrança, em ${formatBillingDate(step.vigenteEm)}. Não há cobrança proporcional.`
                        : ""
                }
                confirmLabel="Trocar de plano"
                errorMessage="Não foi possível agendar a troca. Tente de novo."
                onConfirm={async () => {
                    if (step.kind === "troca_mesmo_ciclo") await flow.confirmSameCycleChange(step.plan)
                }}
            />
            <ConfirmDialog
                open={step.kind === "troca_ciclo"}
                onOpenChange={closer("troca_ciclo")}
                appearance="primary"
                title={step.kind === "troca_ciclo" ? `Mudar para a cobrança ${CYCLE_TEXT[step.ciclo]}?` : "Mudar a cobrança?"}
                description={
                    step.kind === "troca_ciclo"
                        ? `A nova cobrança ${CYCLE_TEXT[step.ciclo]} começa agora e o plano passa a valer assim que o pagamento for confirmado. A assinatura atual não será renovada e não há reembolso do período já pago.`
                        : ""
                }
                confirmLabel="Continuar para o pagamento"
                onConfirm={async () => {
                    if (step.kind === "troca_ciclo") await flow.continueCheckout(step.plan, step.ciclo)
                }}
            />
        </>
    )
}
