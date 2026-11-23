import { billingWindow, type PlanWindow } from "@/features/company-plan/utils/cycle"
import type { BillingCycle } from "./types"

/**
 * Período pago que contém `at`, contado da âncora (contratação) em passos de 1 mês ou 12 meses no
 * relógio de Brasília — "a data se repete" do gateway. Nunca encadeia períodos: o k-ésimo período é
 * sempre `âncora + k ciclos`, então a contratação no dia 31 vence no último dia dos meses curtos e
 * volta ao dia 31 nos longos.
 */
export function periodFor(anchor: Date, ciclo: BillingCycle, at: Date): PlanWindow {
    return billingWindow(anchor, ciclo, at)
}

/** Período informado pelo gateway, ou o calculado pela âncora quando o gateway não manda as datas. */
export function resolvePeriod(input: {
    anchor: Date
    ciclo: BillingCycle
    at: Date
    inicio?: Date | null
    fim?: Date | null
}): PlanWindow {
    if (input.inicio && input.fim && input.fim.getTime() > input.inicio.getTime()) return { inicio: input.inicio, fim: input.fim }
    return periodFor(input.anchor, input.ciclo, input.at)
}
