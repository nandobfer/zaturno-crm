/** Plano da empresa e limites de uso (ZC-12). Módulo PURO. */

/** Consumo ou contagem mudou (payload `{ companyId, feature }`). */
export const PLAN_USAGE_UPDATED_EVENT = "plan-usage-updated"
/** O plano da empresa mudou (payload `{ companyId }`). */
export const COMPANY_PLAN_CHANGED_EVENT = "company-plan-changed"

export const PLAN_LIMIT_REACHED = "PLAN_LIMIT_REACHED"
export const PLAN_LIMIT_TITLE = "Limite do plano atingido"
export const PLAN_UPGRADE_LABEL = "Melhorar plano"

export const MY_PLAN_PATH = "/meu-plano"
export const MY_PLAN_CATALOG_PATH = "/meu-plano/planos"

export const DISCONTINUED_TEXT = (ate: string) => `Este plano foi descontinuado e vale até ${ate}. Escolha outro plano.`
