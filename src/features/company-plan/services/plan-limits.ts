import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { CompanyPlanUsage } from "@/lib/db/models/CompanyPlanUsage"
import { User } from "@/lib/db/models/User"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { DomainError } from "@/lib/auth/company-route"
import { loggerFor } from "@/lib/logger"
import { PLAN_FEATURES, PLAN_LIMIT_FEATURE_IDS, type PlanLimitFeatureId, type PlanPeriodFeatureId, type PlanTotalFeatureId } from "@/features/plans/features"
import { PLAN_LIMIT_REACHED } from "../constants"
import type { CompanyPlanOverviewDto, PlanLimitDetails, PlanTotalUsageDto, PlanUsageItemDto } from "../types"
import { dailyWindow, monthlyWindow, weeklyWindow, type PlanWindow } from "../utils/cycle"
import { planLimitOf } from "../utils/resolve"
import { planLimitMessage } from "../utils/usage-level"
import { toPublicPlan } from "@/features/plans/services/plans-service"
import { getCompanyPlanContext, type CompanyPlanContext } from "./company-plan-service"
import { publishPlanUsageUpdated } from "./plan-events"
import { activeExtraSeats } from "@/features/billing/services/extra-seats"
import { getPaymentsAvailability } from "@/lib/payments/resolve"

/**
 * Limites de uso do plano da empresa (ZC-12). O bloqueio é sempre em 100% e vale igual para quem está na empresa e
 * para a administração da plataforma.
 * - Features de total (usuários, clientes, filiais ativas, números de WhatsApp ativos): contadas ao vivo —
 *   inativar/excluir libera a vaga.
 * - Features por período (por mês / por semana / por dia): reserva atômica em `company_plan_usage`, condicionada ao saldo.
 * Feature não declarada no plano ou "Ilimitado" não limita (o consumo por período é contado mesmo assim, para o Meu
 * plano); valor 0 deixa o recurso indisponível.
 */

export class PlanLimitError extends DomainError {
    constructor(readonly limit: PlanLimitDetails, batch: boolean) {
        super(409, planLimitMessage(limit, batch), PLAN_LIMIT_REACHED, { ...limit, lote: batch })
        this.name = "PlanLimitError"
    }
}

export interface QuotaItem {
    feature: PlanPeriodFeatureId
    n: number
}

export interface QuotaReservation {
    companyId: string
    items: Array<{ feature: PlanPeriodFeatureId; inicio: Date; n: number }>
}

interface LimitOptions {
    /** Operação em lote (importação, convite, campanha): o aviso inclui "precisa de {n}, e restam {saldo}". */
    batch?: boolean
    now?: Date
    session?: ClientSession
}

const log = (companyId: string) => loggerFor({ companyId, module: "company-plan" })

/** Quantidade atual de uma feature de total. Usuários: vínculos com a empresa (ativos e inativos). */
export async function countTotalFeature(companyId: string, feature: PlanTotalFeatureId, session?: ClientSession): Promise<number> {
    await dbConnect()
    if (feature === "usuarios") return User.countDocuments({ "atribuicao.extra.empresas.companyId": companyId })
    const id = new Types.ObjectId(companyId)
    if (feature === "clientes") return Client.countDocuments({ companyId: id })
    if (feature === "numeros_whatsapp") return WhatsAppNumber.countDocuments({ companyId: id, ativo: { $ne: false } }, { session })
    // ZC-47: só as instâncias ativas e não removidas ocupam vaga (desativar libera).
    if (feature === "instancias_whatsapp_web") return WhatsAppWebInstance.countDocuments({ companyId: id, ativo: true, removidaEm: null }, { session })
    return Branch.countDocuments({ companyId: id, ativa: true })
}

function featureWindow(feature: PlanPeriodFeatureId, desde: Date, now: Date): PlanWindow {
    const kind = PLAN_FEATURES[feature].kind
    if (kind === "diario") return dailyWindow(desde, now)
    if (kind === "semanal") return weeklyWindow(desde, now)
    return monthlyWindow(desde, now)
}

async function periodUsage(companyId: string, feature: PlanPeriodFeatureId, inicio: Date): Promise<number> {
    const doc = await CompanyPlanUsage.findOne({ companyId: new Types.ObjectId(companyId), feature, inicio }).select("total").lean<{ total?: number }>()
    return doc?.total ?? 0
}

function details(ctx: CompanyPlanContext, feature: PlanLimitFeatureId, limite: number, necessario: number, usado: number): PlanLimitDetails {
    return { feature, plano: ctx.resolved.plano?.nome ?? "", limite, necessario, saldo: Math.max(0, limite - usado) }
}

/**
 * Limite efetivo de uma feature de total (ponto ÚNICO para bloqueio e indicadores): `usuarios` = o que o plano em vigor
 * inclui + as vagas adicionais ativas (ZC-23). Ilimitado ou não declarado continua sem limite.
 */
export async function effectiveLimit(companyId: string, ctx: CompanyPlanContext, feature: PlanTotalFeatureId, now = new Date()): Promise<number | null | undefined> {
    const limite = planLimitOf(ctx.resolved.plano, feature)
    if (feature !== "usuarios" || limite === null || limite === undefined) return limite
    return limite + (await activeExtraSeats(companyId, now))
}

/** Dá para contratar vagas agora (plano em vigor com preço de vaga, não descontinuado, pagamento disponível)? */
async function canBuySeats(ctx: CompanyPlanContext): Promise<boolean> {
    const vaga = planLimitOf(ctx.resolved.plano, "vaga_adicional")
    if (typeof vaga !== "number" || vaga <= 0 || ctx.resolved.descontinuadoAte) return false
    return (await getPaymentsAvailability()).disponivel
}

/** Bloqueia (409 `PLAN_LIMIT_REACHED`) quando acrescentar `n` passaria do limite de uma feature de total. */
export async function assertCanAdd(companyId: string, feature: PlanTotalFeatureId, n = 1, options: LimitOptions = {}): Promise<void> {
    if (n <= 0) return
    const now = options.now ?? new Date()
    const ctx = await getCompanyPlanContext(companyId, now)
    const limite = await effectiveLimit(companyId, ctx, feature, now)
    if (limite === null || limite === undefined) return
    const atual = await countTotalFeature(companyId, feature, options.session)
    if (atual + n > limite) {
        log(companyId).info({ feature, limite, atual, n }, "[plano] Limite do plano atingido")
        const limit = details(ctx, feature, limite, n, atual)
        if (feature === "usuarios") limit.vagas = await canBuySeats(ctx)
        throw new PlanLimitError(limit, options.batch ?? false)
    }
}

/** Usuários novos em cada empresa vinculada (cadastro, convite em lote, nova empresa no vínculo). */
export async function assertUsersFit(companyIds: readonly string[], n = 1, options: LimitOptions = {}): Promise<void> {
    for (const companyId of new Set(companyIds)) await assertCanAdd(companyId, "usuarios", n, options)
}

/** Confere o saldo das features por período sem consumir (prévia/aprovação). */
export async function assertQuotaAvailable(companyId: string, items: QuotaItem[], options: LimitOptions = {}): Promise<void> {
    const now = options.now ?? new Date()
    const ctx = await getCompanyPlanContext(companyId, now)
    for (const item of items) {
        const limite = planLimitOf(ctx.resolved.plano, item.feature)
        if (limite === null || limite === undefined) continue
        const usado = await periodUsage(companyId, item.feature, featureWindow(item.feature, ctx.resolved.desde, now).inicio)
        if (usado + item.n > limite) throw new PlanLimitError(details(ctx, item.feature, limite, item.n, usado), options.batch ?? false)
    }
}

function isDuplicateKey(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && (error as { code?: number }).code === 11000)
}

/** Reserva `n` na janela; `false` quando não há saldo. */
async function reserve(companyId: string, feature: PlanPeriodFeatureId, window: PlanWindow, n: number, limite: number | null | undefined): Promise<boolean> {
    const key = { companyId: new Types.ObjectId(companyId), feature, inicio: window.inicio }
    const unlimited = limite === null || limite === undefined
    if (!unlimited && n > limite) return false
    const filter = unlimited ? key : { ...key, total: { $lte: limite - n } }
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const doc = await CompanyPlanUsage.findOneAndUpdate(filter, { $inc: { total: n }, $setOnInsert: { fim: window.fim } }, { upsert: true, new: true })
            return Boolean(doc)
        } catch (error) {
            if (!isDuplicateKey(error)) throw error
            // Corrida na criação da janela (sem limite: tenta de novo) ou janela já acima do saldo (com limite).
            if (!unlimited) return false
        }
    }
    return false
}

/** Devolve uma reserva (operação que não chegou a acontecer). */
export async function releaseQuota(reservation: QuotaReservation): Promise<void> {
    for (const item of reservation.items) {
        await CompanyPlanUsage.updateOne(
            { companyId: new Types.ObjectId(reservation.companyId), feature: item.feature, inicio: item.inicio },
            { $inc: { total: -item.n } },
        )
    }
}

/**
 * Consome as features por período, todas ou nenhuma: se uma não tiver saldo, devolve as já reservadas e bloqueia com
 * 409 `PLAN_LIMIT_REACHED` (a do Agente Vendedor por dia e por mês agem juntas: vale a que bater primeiro).
 */
export async function consumeQuota(companyId: string, items: QuotaItem[], options: LimitOptions = {}): Promise<QuotaReservation> {
    const now = options.now ?? new Date()
    const ctx = await getCompanyPlanContext(companyId, now)
    const reservation: QuotaReservation = { companyId, items: [] }
    for (const item of items) {
        if (item.n <= 0) continue
        const window = featureWindow(item.feature, ctx.resolved.desde, now)
        const limite = planLimitOf(ctx.resolved.plano, item.feature)
        const ok = await reserve(companyId, item.feature, window, item.n, limite)
        if (!ok) {
            await releaseQuota(reservation)
            const usado = await periodUsage(companyId, item.feature, window.inicio)
            log(companyId).info({ feature: item.feature, limite, usado, n: item.n }, "[plano] Limite do plano atingido")
            throw new PlanLimitError(details(ctx, item.feature, limite ?? 0, item.n, usado), options.batch ?? false)
        }
        reservation.items.push({ feature: item.feature, inicio: window.inicio, n: item.n })
    }
    if (reservation.items[0]) void publishPlanUsageUpdated(companyId, reservation.items[0].feature)
    return reservation
}

function iso(window: PlanWindow) {
    return { inicio: window.inicio.toISOString(), fim: window.fim.toISOString() }
}

/**
 * Uso de UMA feature de total (indicador de filiais em Cadastros › Empresa): mesma contagem da guarda de escrita
 * (`countTotalFeature`) e mesmo limite (`planLimitOf`), para que indicador e bloqueio nunca divirjam.
 */
export async function getTotalFeatureUsage(companyId: string, feature: PlanTotalFeatureId, now = new Date()): Promise<PlanTotalUsageDto> {
    const ctx = await getCompanyPlanContext(companyId, now)
    const limite = await effectiveLimit(companyId, ctx, feature, now)
    const item: PlanUsageItemDto = { feature, label: PLAN_FEATURES[feature].label, limite: limite ?? null, usado: await countTotalFeature(companyId, feature), janela: null }
    return { item, limiares: ctx.catalog.limiares }
}

/** Visão do Meu plano: plano, cobrança, ciclo atual e o uso das features numéricas. */
export async function getCompanyPlanOverview(companyId: string, now = new Date()): Promise<CompanyPlanOverviewDto> {
    const ctx = await getCompanyPlanContext(companyId, now)
    const { plano, desde } = ctx.resolved
    const vagasAtivas = await activeExtraSeats(companyId, now)
    const uso: PlanUsageItemDto[] = await Promise.all(
        PLAN_LIMIT_FEATURE_IDS.map(async (feature): Promise<PlanUsageItemDto> => {
            const limite = planLimitOf(plano, feature)
            const def = PLAN_FEATURES[feature]
            if (def.kind === "gasto") {
                // Gasto com WhatsApp (ZC-45): o consumo estimado no ciclo, pelo mesmo ponto dos limites de gasto.
                const { spendCycleUsage } = await import("@/features/whatsapp/costs/spend-status")
                return { feature, label: def.label, limite: limite ?? null, usado: await spendCycleUsage(companyId, desde, now), janela: iso(monthlyWindow(desde, now)) }
            }
            if (def.kind === "total") {
                const efetivo = feature === "usuarios" && typeof limite === "number" ? limite + vagasAtivas : limite
                return { feature, label: def.label, limite: efetivo ?? null, usado: await countTotalFeature(companyId, feature as PlanTotalFeatureId), janela: null }
            }
            const window = featureWindow(feature as PlanPeriodFeatureId, desde, now)
            return { feature, label: def.label, limite: limite ?? null, usado: await periodUsage(companyId, feature as PlanPeriodFeatureId, window.inicio), janela: iso(window) }
        }),
    )
    const vaga = planLimitOf(plano, "vaga_adicional")
    return {
        plano: plano ? toPublicPlan(plano) : null,
        escolhidoId: ctx.resolved.escolhidoId,
        cobranca: ctx.resolved.cobranca,
        ciclo: iso(monthlyWindow(desde, now)),
        descontinuadoAte: ctx.resolved.descontinuadoAte?.toISOString() ?? null,
        vagaAdicional: typeof vaga === "number" ? vaga : null,
        usuariosIncluidos: (() => {
            const incluidos = planLimitOf(plano, "usuarios")
            return typeof incluidos === "number" ? incluidos : null
        })(),
        vagasAtivas,
        uso,
        limiares: ctx.catalog.limiares,
    }
}

/** Para os pontos de criação: publica que uma contagem de total mudou (cliente, filial, usuário). Nunca lança. */
export function notifyTotalChanged(companyId: string, feature: PlanTotalFeatureId): void {
    void publishPlanUsageUpdated(companyId, feature)
}
