import { LEGACY_ANNUAL_DISCOUNT } from "../constants"
import type { PlanFeatureId } from "../features"
import type { PlanBenefitInput, PlanInput } from "../schemas"
import { annualTotalFromMonthly, round2 } from "./annual-price"

/**
 * Conversão dos planos gravados antes da ZC-12 (benefício em texto livre, `preco` + `periodo`). Módulo PURO, usado pela
 * migração e, como rede de segurança, pela leitura de um documento ainda no formato antigo.
 */

export interface LegacyPlan {
    id: string
    nome: string
    publico?: string | null
    preco?: number | null
    periodo?: "mensal" | "anual" | string | null
    beneficios?: unknown[] | null
    destaque?: boolean | null
    ativo?: boolean | null
}

export interface LegacyConversion {
    plan: Omit<PlanInput, "padrao">
    /** Benefícios de módulo (sempre ativos para todos) que saíram do plano. */
    modulosRemovidos: string[]
    /** Textos que não correspondem a nenhuma feature e saíram do plano (registrados na migração). */
    naoReconhecidos: string[]
    /** Feature repetida no mesmo plano: fica a primeira. */
    repetidos: string[]
}

const MODULE_PATTERNS = [/\bcrm\b/, /tarefas/, /agenda/, /atendimento/, /catalogo/, /carteira/, /publicos?\b/, /dashboard/, /classificador/]

function normalize(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
}

/** Primeiro número do texto, com ponto de milhar ("1.500" → 1500) ou decimal com vírgula ("R$ 29,90"). */
function firstNumber(text: string): number | null {
    const match = text.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/)
    if (!match) return null
    return Number(match[0].replace(/\./g, "").replace(",", "."))
}

/** Feature de um texto antigo; `null` quando não há como associar. */
export function legacyBenefitFeature(text: string): PlanFeatureId | null {
    const t = normalize(text)
    if (t.includes("vaga adicional")) return "vaga_adicional"
    if (t.includes("agente vendedor") && t.includes("conversa")) return /\bdia\b|diari/.test(t) ? "agente_conversas_dia" : "agente_conversas_mes"
    if (t.includes("destinatari")) return "destinatarios_mes"
    if (t.includes("campanha")) return "campanhas_mes"
    if (t.includes("cotac")) return "cotacoes_mes"
    if (t.includes("filia")) return "filiais"
    if (t.includes("cliente")) return "clientes"
    if (t.includes("usuario")) return "usuarios"
    return null
}

function legacyBenefit(text: string): PlanBenefitInput | null {
    const feature = legacyBenefitFeature(text)
    if (!feature) return null
    const t = normalize(text)
    if (feature !== "vaga_adicional" && /ilimitad/.test(t)) return { rotulo: text.trim(), feature, valor: null }
    const valor = firstNumber(feature === "vaga_adicional" ? t.slice(t.indexOf("r$") >= 0 ? t.indexOf("r$") : 0) : t)
    if (valor === null) return null
    return { rotulo: text.trim(), feature, valor: feature === "vaga_adicional" ? round2(valor) : Math.round(valor) }
}

function isModuleBenefit(text: string): boolean {
    const t = normalize(text)
    return MODULE_PATTERNS.some((pattern) => pattern.test(t))
}

export function isLegacyPlan(plan: unknown): boolean {
    if (!plan || typeof plan !== "object") return false
    const value = plan as Record<string, unknown>
    if (typeof value.precoMensal === "number") return false
    return typeof value.preco === "number" || (Array.isArray(value.beneficios) && value.beneficios.some((item) => typeof item === "string"))
}

export function convertLegacyPlan(plan: LegacyPlan): LegacyConversion {
    const base = typeof plan.preco === "number" ? plan.preco : 0
    const precoMensal = plan.periodo === "anual" ? round2(base / 12) : round2(base)
    const precoAnualMensal = round2(precoMensal * (1 - LEGACY_ANNUAL_DISCOUNT))
    const beneficios: PlanBenefitInput[] = []
    const modulosRemovidos: string[] = []
    const naoReconhecidos: string[] = []
    const repetidos: string[] = []
    for (const raw of plan.beneficios ?? []) {
        if (typeof raw !== "string" || !raw.trim()) continue
        const benefit = legacyBenefit(raw)
        if (benefit) {
            if (beneficios.some((item) => item.feature === benefit.feature)) repetidos.push(raw)
            else beneficios.push(benefit)
        } else if (isModuleBenefit(raw)) modulosRemovidos.push(raw)
        else naoReconhecidos.push(raw)
    }
    return {
        plan: {
            id: plan.id,
            nome: plan.nome,
            publico: plan.publico ?? "",
            precoMensal,
            precoAnualMensal,
            precoAnualTotal: annualTotalFromMonthly(precoAnualMensal),
            beneficios,
            destaque: Boolean(plan.destaque),
            ativo: plan.ativo !== false,
        },
        modulosRemovidos,
        naoReconhecidos,
        repetidos,
    }
}

/** Plano padrão inicial da conversão: o "Lua"; sem ele, o ativo de menor preço mensal; sem ativo, o primeiro. */
export function pickLegacyDefault(plans: ReadonlyArray<Pick<PlanInput, "id" | "nome" | "ativo" | "precoMensal">>): string | null {
    const lua = plans.find((plan) => normalize(plan.nome).trim() === "lua")
    if (lua) return lua.id
    const active = plans.filter((plan) => plan.ativo).sort((a, b) => a.precoMensal - b.precoMensal)
    return active[0]?.id ?? plans[0]?.id ?? null
}
