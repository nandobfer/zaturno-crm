import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { loggerFor } from "@/lib/logger"
import { AlertSettings } from "@/lib/db/models/AlertSettings"
import { WhatsAppCostSettings, type IWhatsAppCostSettings } from "@/lib/db/models/WhatsAppCostSettings"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { getCompanyPlanContext } from "@/features/company-plan/services/company-plan-service"
import { monthlyWindow } from "@/features/company-plan/utils/cycle"
import { planLimitOf } from "@/features/company-plan/utils/resolve"
import { numberTitle } from "@/features/whatsapp/numbers/title"
import { parseCostAlertConfig } from "./alert-config"
import { WHATSAPP_COST_ALERT_TYPE, WHATSAPP_SPEND_FEATURE } from "./keys"
import { computeLimitState } from "./spend-level"
import type { SpendLimitStateDto, SpendOverviewDto } from "./types"

/**
 * Estado dos limites mensais de gasto com WhatsApp (ZC-45) — ponto ÚNICO usado pela guarda de envio, pelas barras da
 * aba Custos, pelo Meu plano, pelo alerta, pela faixa do topo e pelas ferramentas. Ciclo = mês do plano da empresa
 * (`monthlyWindow(plano.desde)`); consumo = custo estimado no ciclo.
 */

export interface SpendSettings {
    empresa: { limite: number | null; aoAtingir: IWhatsAppCostSettings["empresa"]["aoAtingir"] }
    numeros: Array<{ whatsappNumberId: string; limite: number | null; aoAtingir: IWhatsAppCostSettings["empresa"]["aoAtingir"] }>
}

export const DEFAULT_SPEND_SETTINGS: SpendSettings = { empresa: { limite: null, aoAtingir: "so_avisar" }, numeros: [] }

export async function loadSpendSettings(companyId: string): Promise<SpendSettings> {
    await dbConnect()
    const doc = (await WhatsAppCostSettings.findOne({ companyId: new Types.ObjectId(companyId) }).lean()) as IWhatsAppCostSettings | null
    if (!doc) return DEFAULT_SPEND_SETTINGS
    return {
        empresa: { limite: doc.empresa?.limite ?? null, aoAtingir: doc.empresa?.aoAtingir ?? "so_avisar" },
        numeros: (doc.numeros ?? []).map((item) => ({ whatsappNumberId: String(item.whatsappNumberId), limite: item.limite ?? null, aoAtingir: item.aoAtingir ?? "so_avisar" })),
    }
}

/** Limiares das barras: os percentuais de aviso e crítico do alerta de custo (padrão 80% e 100%). */
export async function loadSpendThresholds(companyId: string): Promise<{ aviso: number; critico: number }> {
    const doc = await AlertSettings.findOne({ companyId: new Types.ObjectId(companyId) }).select({ tipos: 1 }).lean<{ tipos?: Record<string, { config?: unknown }> }>()
    const config = parseCostAlertConfig(doc?.tipos?.[WHATSAPP_COST_ALERT_TYPE]?.config)
    return { aviso: config.percentualAviso, critico: config.percentualCritico }
}

/** Base dos limites: ciclo, plano, configuração, consumo do ciclo (total e por número) e os números da empresa. */
export interface SpendBasis {
    ciclo: { inicio: Date; fim: Date }
    planoNome: string | null
    planLimit: number | null
    settings: SpendSettings
    limiares: { aviso: number; critico: number }
    totalMicros: number
    porNumero: Record<string, number>
    /** Números da empresa (id → nome de exibição), ativos e inativos. */
    titles: Map<string, string>
}

async function loadSpendPlan(companyId: string, now: Date) {
    const planCtx = await getCompanyPlanContext(companyId, now)
    return {
        ciclo: monthlyWindow(planCtx.resolved.desde, now),
        planoNome: planCtx.resolved.plano?.nome ?? null,
        planLimit: planLimitOf(planCtx.resolved.plano, WHATSAPP_SPEND_FEATURE) ?? null,
    }
}

type SpendLimits = Awaited<ReturnType<typeof loadSpendPlan>> & { settings: SpendSettings }

const hasLocalLimit = (settings: SpendSettings) => settings.empresa.limite !== null || settings.numeros.some((item) => item.limite !== null)

export async function loadSpendBasis(companyId: string, now = new Date()): Promise<SpendBasis> {
    await dbConnect()
    const [plan, settings] = await Promise.all([loadSpendPlan(companyId, now), loadSpendSettings(companyId)])
    return completeSpendBasis(companyId, now, { ...plan, settings })
}

async function completeSpendBasis(companyId: string, now: Date, limits: SpendLimits): Promise<SpendBasis> {
    const { estimateCompanyCost } = await import("./cost-service")
    const [limiares, numbers, estimate] = await Promise.all([
        loadSpendThresholds(companyId),
        WhatsAppNumber.find({ companyId: new Types.ObjectId(companyId) }).select({ rotulo: 1, verifiedName: 1, displayPhoneNumber: 1, phoneNumberId: 1 }).sort({ createdAt: 1 }).lean(),
        estimateCompanyCost(companyId, { inicio: limits.ciclo.inicio, fim: now }),
    ])
    return {
        ...limits,
        limiares,
        totalMicros: estimate.totalMicros,
        porNumero: estimate.porNumero,
        titles: new Map(numbers.map((doc) => [String(doc._id), numberTitle(doc)])),
    }
}

export async function getSpendOverview(companyId: string, now = new Date()): Promise<SpendOverviewDto> {
    return spendOverviewOf(await loadSpendBasis(companyId, now))
}

function spendOverviewOf({ ciclo, planoNome, planLimit, settings, limiares, totalMicros: total, porNumero, titles }: SpendBasis): SpendOverviewDto {
    const empresa: SpendLimitStateDto = {
        ...computeLimitState({ escopo: "empresa", consumoMicros: total, companyTotalMicros: total, plano: planLimit, empresa: settings.empresa.limite, numero: null, aoAtingirEmpresa: settings.empresa.aoAtingir, aoAtingirNumero: "so_avisar", limiares }),
        numeroId: null,
        numeroTitulo: null,
    }
    const numeros = settings.numeros
        .filter((item) => item.limite !== null && titles.has(item.whatsappNumberId))
        .map((item): SpendLimitStateDto => ({
            ...computeLimitState({
                escopo: "numero",
                consumoMicros: porNumero[item.whatsappNumberId] ?? 0,
                companyTotalMicros: total,
                plano: planLimit,
                empresa: settings.empresa.limite,
                numero: item.limite,
                aoAtingirEmpresa: settings.empresa.aoAtingir,
                aoAtingirNumero: item.aoAtingir,
                limiares,
            }),
            numeroId: item.whatsappNumberId,
            numeroTitulo: titles.get(item.whatsappNumberId) ?? null,
        }))
    return {
        ciclo: { inicio: ciclo.inicio.toISOString(), fim: ciclo.fim.toISOString() },
        plano: { nome: planoNome, limite: planLimit },
        empresa,
        numeros,
        consumoPorNumero: Object.fromEntries([...titles.keys()].map((id) => [id, Math.floor((porNumero[id] ?? 0) / 10_000) / 100])),
        limiares,
    }
}

/** Consumo do ciclo para o Meu plano (`gasto_whatsapp_mes`), em reais. */
export async function spendCycleUsage(companyId: string, desde: Date, now = new Date()): Promise<number> {
    const { estimateCompanyCost } = await import("./cost-service")
    const ciclo = monthlyWindow(desde, now)
    const estimate = await estimateCompanyCost(companyId, { inicio: ciclo.inicio, fim: now })
    return Math.round(estimate.totalMicros / 10_000) / 100
}

/** Estado de um limite para a guarda: a ação efetiva do número (ou da empresa) e se o plano foi atingido. */
export interface SpendDecisionState {
    empresa: SpendLimitStateDto
    numeros: SpendLimitStateDto[]
    plano: { nome: string | null; limite: number | null }
    /** Número sem limite próprio: vale o estado da empresa. */
    forNumber: (numberId: string | null) => SpendLimitStateDto
}

const CACHE_MS = 30_000
const UNLIMITED_GRACE_MS = CACHE_MS
const CONFIG_RETRY_MS = 5_000
type UnlimitedSnapshot = { until: number; state: SpendDecisionState }
type DecisionCacheEntry = { until: number; state: Promise<SpendDecisionState>; unlimited?: UnlimitedSnapshot }
const cache = new Map<string, DecisionCacheEntry>()

/** Sem nenhum limite (plano ilimitado ou sem a feature, empresa e números sem limite): nada a proteger. */
function unlimitedState(planoNome: string | null): SpendDecisionState {
    const empresa: SpendLimitStateDto = {
        escopo: "empresa",
        numeroId: null,
        numeroTitulo: null,
        consumo: 0,
        limites: { plano: null, empresa: null, numero: null },
        vigente: null,
        percent: null,
        nivel: "ok",
        atingido: false,
        excedido: 0,
        aoAtingir: "so_avisar",
        acaoEfetiva: "so_avisar",
    }
    return { empresa, numeros: [], plano: { nome: planoNome, limite: null }, forNumber: () => empresa }
}

/**
 * Estado do gasto para a guarda, guardado na memória do processo por 30 s (rajadas de envio não refazem a agregação).
 * Lê antes só o plano e os limites (leituras baratas): sem nenhum limite, libera sem agregar o consumo — uma falha da
 * agregação ou dos preços só pode negar envios de quem tem algum limite a proteger.
 */
export function spendDecisionState(companyId: string, now = new Date()): Promise<SpendDecisionState> {
    const at = Date.now()
    const cached = cache.get(companyId)
    if (cached && at < cached.until) return cached.state
    const previous = cached?.unlimited
    const state = Promise.resolve().then(async (): Promise<SpendDecisionState> => {
        const [plan, settings] = await Promise.allSettled([loadSpendPlan(companyId, now), loadSpendSettings(companyId)])
        if (plan.status === "rejected" || settings.status === "rejected") {
            const err = plan.status === "rejected" ? plan.reason : (settings as PromiseRejectedResult).reason
            const oneSourceStillUnlimited = plan.status === "fulfilled" ? plan.value.planLimit === null : settings.status === "fulfilled" && !hasLocalLimit(settings.value)
            const checkedAt = Date.now()
            if (!previous || checkedAt >= previous.until || !oneSourceStillUnlimited || cache.get(companyId) !== entry) throw err
            entry.unlimited = previous
            entry.until = Math.min(checkedAt + CONFIG_RETRY_MS, previous.until)
            loggerFor({ companyId }).warn({ err }, "[whatsapp] Usando confirmação recente de ausência de limite após falha parcial de leitura")
            return previous.state
        }
        if (plan.value.planLimit === null && !hasLocalLimit(settings.value)) {
            const unlimited = unlimitedState(plan.value.planoNome)
            entry.unlimited = { until: at + CACHE_MS + UNLIMITED_GRACE_MS, state: unlimited }
            return unlimited
        }
        const overview = spendOverviewOf(await completeSpendBasis(companyId, now, { ...plan.value, settings: settings.value }))
        return {
            empresa: overview.empresa,
            numeros: overview.numeros,
            plano: overview.plano,
            forNumber: (numberId: string | null) => overview.numeros.find((item) => item.numeroId === numberId) ?? overview.empresa,
        }
    })
    const entry: DecisionCacheEntry = { until: at + CACHE_MS, state }
    cache.set(companyId, entry)
    state.catch(() => {
        if (cache.get(companyId)?.state === state) cache.delete(companyId)
    })
    return state
}

/** Limites alterados: a próxima guarda relê o estado. */
export function invalidateSpendState(companyId: string): void {
    cache.delete(companyId)
}
