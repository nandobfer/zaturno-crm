/** Planos da plataforma (integração "Planos", ZC-9/ZC-12). Módulo PURO: tela e servidor. */

export const PLAN_NAME_MAX = 40
export const PLAN_AUDIENCE_MAX = 160
export const PLAN_BENEFIT_MAX = 120
export const PLAN_BENEFITS_MAX = 20
export const PLAN_PRICE_MAX = 1_000_000
/** Maior valor de limite aceito num benefício (quantidade). */
export const PLAN_LIMIT_MAX = 100_000_000

/** Desconto da conversão dos planos antigos para o preço anual (migração ZC-12). */
export const LEGACY_ANNUAL_DISCOUNT = 0.1

/** Limiares de alerta globais (% do limite): verde até `alerta`, amarelo até `critico`, vermelho depois. */
export const DEFAULT_PLAN_THRESHOLDS = { alerta: 80, critico: 95 } as const

/** Evento no canal `private-integration-planos` (payload `{ version }`). */
export const PLANS_UPDATED_EVENT = "plans-updated"

export const PLAN_DEFAULT_LOCKED_MESSAGE = "O plano padrão não pode ser excluído nem desativado. Marque outro plano como padrão antes."
