/** Planos da página inicial (integração "Planos", ZC-9). Módulo PURO: tela e servidor. */

export const PLAN_PERIODS = ["mensal", "anual"] as const
export type PlanPeriod = (typeof PLAN_PERIODS)[number]

/** Rótulo do período no formulário. */
export const PLAN_PERIOD_LABELS: Record<PlanPeriod, string> = { mensal: "Por mês", anual: "Por ano" }

/** Sufixo do preço na página inicial ("R$ 199,00/mês"). */
export const PLAN_PERIOD_SUFFIX: Record<PlanPeriod, string> = { mensal: "/mês", anual: "/ano" }

export const PLAN_NAME_MAX = 40
export const PLAN_AUDIENCE_MAX = 160
export const PLAN_BENEFIT_MAX = 120
export const PLAN_BENEFITS_MAX = 20
export const PLAN_PRICE_MAX = 1_000_000

/** Evento no canal `private-integration-planos` (payload `{ version }`). */
export const PLANS_UPDATED_EVENT = "plans-updated"
