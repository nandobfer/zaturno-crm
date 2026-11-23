"use client"

import { Button } from "@/components/zaturno/button"
import { Modal, ModalClose } from "@/components/zaturno/modal"
import type { PublicPlanDto } from "@/features/plans/types"
import { formatMonthlyPrice, formatPlanPriceShort } from "@/features/plans/utils/format-price"
import { pricedCycles } from "../utils/subscribe-footer"

interface PlanCycleDialogProps {
    plan: PublicPlanDto
    open: boolean
    onOpenChange: (open: boolean) => void
    onChoose: (ciclo: "mensal" | "anual") => void
    /** Clique em andamento (ex.: criando o checkout). */
    pending?: boolean
}

const CYCLE_LABEL = { mensal: "Mensal", anual: "Anual" } as const

/**
 * Escolha da cobrança do plano (ZC-23, §5): os mesmos preços do card. Ciclo sem preço fica desabilitado. Animação de
 * entrada e saída e foco preservado pelo `Modal` do Design System.
 */
export function PlanCycleDialog({ plan, open, onOpenChange, onChoose, pending = false }: PlanCycleDialogProps) {
    const ciclos = pricedCycles(plan)
    const options = [
        { ciclo: "mensal" as const, preco: formatMonthlyPrice(plan) },
        { ciclo: "anual" as const, preco: `${formatPlanPriceShort(plan.precoAnualTotal)} por ano (${formatPlanPriceShort(plan.precoAnualMensal)}/mês)` },
    ]
    return (
        <Modal
            title={`Assinar o plano ${plan.nome}`}
            description="Escolha como prefere pagar."
            open={open}
            onOpenChange={onOpenChange}
            size="sm"
            footer={
                <ModalClose>
                    <Button appearance="subtle">Cancelar</Button>
                </ModalClose>
            }
        >
            <ul className="flex flex-col gap-100 pb-200" aria-label="Cobrança">
                {options.map(({ ciclo, preco }) => {
                    const disabled = !ciclos.includes(ciclo)
                    return (
                        <li key={ciclo}>
                            <Button
                                className="w-full justify-between"
                                appearance={ciclo === "mensal" ? "primary" : "default"}
                                disabled={disabled}
                                isLoading={pending}
                                aria-label={`Assinar o plano ${plan.nome}, cobrança ${ciclo}`}
                                onClick={() => onChoose(ciclo)}
                            >
                                <span>{CYCLE_LABEL[ciclo]}</span>
                                <span>{disabled ? "Indisponível" : preco}</span>
                            </Button>
                        </li>
                    )
                })}
            </ul>
        </Modal>
    )
}
