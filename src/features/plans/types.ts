import type { PlanInput, PlanThresholds } from "./schemas"

export type PlanDto = PlanInput
export type PlanBenefitDto = PlanDto["beneficios"][number]

export interface PlansSettingsDto {
    planos: PlanDto[]
    limiares: PlanThresholds
    /** Texto do botão de assinatura dos cards (padrão "Assinar"). */
    textoBotaoAssinatura: string
    version: number
}

/** O que a página inicial (e a página de planos do app) mostra de cada plano. O selo "Plano padrão" nunca sai daqui. */
export type PublicPlanDto = Omit<PlanDto, "ativo" | "padrao">
