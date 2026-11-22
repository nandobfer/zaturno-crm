import { DEFAULT_PLAN_THRESHOLDS } from "../constants"
import { PLAN_FEATURE_IDS, type PlanFeatureId } from "../features"
import type { PlanThresholds } from "../schemas"
import type { PlanDto } from "../types"
import { convertLegacyPlan, isLegacyPlan, pickLegacyDefault, type LegacyPlan } from "./legacy"

/**
 * Leitura dos planos gravados em `platform_plans`, já no formato da ZC-12. Um documento ainda no formato antigo (a
 * migração não rodou) é convertido na leitura pela mesma regra da migração. Garante um único padrão: sem nenhum
 * marcado, vale a regra da conversão (Lua, ou o ativo de menor preço). Módulo PURO.
 */

type StoredBenefit = { rotulo?: unknown; feature?: unknown; valor?: unknown }
type StoredPlan = Record<string, unknown>

const isFeature = (value: unknown): value is PlanFeatureId => typeof value === "string" && (PLAN_FEATURE_IDS as readonly string[]).includes(value)

function currentPlan(raw: StoredPlan): PlanDto {
    const beneficios = Array.isArray(raw.beneficios) ? (raw.beneficios as StoredBenefit[]) : []
    return {
        id: String(raw.id),
        nome: String(raw.nome ?? ""),
        publico: typeof raw.publico === "string" ? raw.publico : "",
        precoMensal: Number(raw.precoMensal ?? 0),
        precoAnualMensal: Number(raw.precoAnualMensal ?? 0),
        precoAnualTotal: Number(raw.precoAnualTotal ?? 0),
        beneficios: beneficios.flatMap((item) =>
            item && typeof item.rotulo === "string" && isFeature(item.feature)
                ? [{ rotulo: item.rotulo, feature: item.feature, valor: typeof item.valor === "number" ? item.valor : null }]
                : [],
        ),
        destaque: Boolean(raw.destaque),
        padrao: Boolean(raw.padrao),
        ativo: raw.ativo !== false,
    }
}

export function normalizeStoredPlans(raw: readonly unknown[] | null | undefined): PlanDto[] {
    const list = (raw ?? []).filter((item): item is StoredPlan => Boolean(item) && typeof item === "object")
    const planos = list.map((item) => (isLegacyPlan(item) ? { ...convertLegacyPlan(item as unknown as LegacyPlan).plan, padrao: false } : currentPlan(item)))
    const defaults = planos.filter((plan) => plan.padrao && plan.ativo)
    if (defaults.length === 1) return planos.map((plan) => (plan.padrao && !plan.ativo ? { ...plan, padrao: false } : plan))
    const chosen = defaults[0]?.id ?? pickLegacyDefault(planos)
    return planos.map((plan) => ({ ...plan, padrao: plan.id === chosen, ativo: plan.id === chosen ? true : plan.ativo }))
}

export function normalizeThresholds(raw: unknown): PlanThresholds {
    const value = raw as Partial<PlanThresholds> | null | undefined
    if (value && typeof value.alerta === "number" && typeof value.critico === "number" && value.alerta < value.critico) {
        return { alerta: value.alerta, critico: value.critico }
    }
    return { ...DEFAULT_PLAN_THRESHOLDS }
}
