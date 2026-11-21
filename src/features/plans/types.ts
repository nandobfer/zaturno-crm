import type { PlanInput } from "./schemas"

export type PlanDto = PlanInput

export interface PlansSettingsDto {
    planos: PlanDto[]
    version: number
}

/** O que a página inicial mostra de cada plano ativo. */
export type PublicPlanDto = Omit<PlanDto, "ativo">
