import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { WhatsAppNumber, type IWhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import { WhatsAppSentMessage } from "@/lib/db/models/WhatsAppSentMessage"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { credentialsOf } from "@/features/whatsapp/numbers/credentials"
import { PRICING_MISSING_MESSAGE, PRICING_NO_COST_WARNING } from "@/features/whatsapp/meta/pricing-analytics"
import { categoryLabel, fromMicros, SEND_ORIGIN_LABELS, SHARED_NUMBER_NOTICE, type SendOrigin } from "./constants"
import { brDayStart, emptyEstimate, estimateCost, type CostEstimate, type SentGroup } from "./estimate"
import { dayStart, isSharedNumber, numberCostReport, reconcileReport, registeredBucketOf, reportCostByCategory, type RegisteredBucket, type ReportReconciliation } from "./meta-real-cost"
import { loadPricingEntries } from "./pricing-service"
import type { CostsQuery } from "./schemas"
import { getSpendOverview } from "./spend-status"
import type { RealCostDto, WhatsAppCostsDto } from "./types"

/**
 * Consumo do WhatsApp da empresa (ZC-45): o estimado pelos preços da integração (a partir do registro de envios) e o
 * custo real consultado na Meta, cada um com a sua rota (falha da Meta não derruba o estimado). Toda consulta é filtrada
 * pelo `companyId` resolvido do slug; a única leitura fora da empresa é a contagem de mensagens de serviço do mesmo
 * número de telefone para a franquia grátis, que a Meta conta por número (só contagens, sem dado da outra empresa).
 */

const DAY_MS = 86_400_000
export const COST_BEFORE_FIRST_SENDS = "O custo aparece depois dos primeiros envios."
export const COST_NO_NUMBERS = "Nenhum número de WhatsApp cadastrado."
export const COST_NUMBER_WITHOUT_DISPLAY = "Um número ainda não tem o número de exibição lido na Meta: atualize os dados do número."
export const COST_SHARED_WITHOUT_SENDS = "O número é usado também por outra empresa e não há envios registrados no período para ratear o custo."

export interface CostRange {
    inicio: Date
    fim: Date
}

/** Período da consulta (padrão: últimos 30 dias). */
export function costRange(query: Pick<CostsQuery, "from" | "to">, now: Date): CostRange {
    const fim = query.to ? new Date(query.to) : now
    const inicio = query.from ? new Date(query.from) : new Date(fim.getTime() - 30 * DAY_MS)
    return { inicio, fim }
}

const notFailed = { status: { $ne: "falha" }, reacao: { $ne: true } }

async function loadSentGroups(companyId: string, range: CostRange, numberId?: string | null): Promise<SentGroup[]> {
    const match: Record<string, unknown> = { companyId: new Types.ObjectId(companyId), enviadaEm: { $gte: range.inicio, $lte: range.fim }, ...notFailed }
    if (numberId) match.whatsappNumberId = new Types.ObjectId(numberId)
    const rows = (await WhatsAppSentMessage.aggregate([
        { $match: match },
        {
            $group: {
                _id: {
                    origem: "$origem",
                    whatsappNumberId: "$whatsappNumberId",
                    phoneNumberId: "$phoneNumberId",
                    template: "$template",
                    templateCategoria: "$templateCategoria",
                    registrada: { $ne: [{ $ifNull: ["$cobranca", null] }, null] },
                    categoria: "$cobranca.categoria",
                    cobravel: "$cobranca.cobravel",
                    entregue: { $in: ["$status", ["entregue", "lida"]] },
                    dia: { $dateToString: { format: "%Y-%m-%d", date: "$enviadaEm", timezone: "-03:00" } },
                },
                total: { $sum: 1 },
            },
        },
    ])) as Array<{ _id: Omit<SentGroup, "total" | "whatsappNumberId"> & { whatsappNumberId: Types.ObjectId }; total: number }>
    return rows.map(({ _id, total }) => ({
        origem: (_id.origem ?? "outros") as SendOrigin,
        whatsappNumberId: String(_id.whatsappNumberId),
        phoneNumberId: _id.phoneNumberId,
        template: Boolean(_id.template),
        templateCategoria: _id.templateCategoria ?? null,
        registrada: Boolean(_id.registrada),
        categoria: _id.categoria ?? null,
        cobravel: _id.cobravel ?? null,
        entregue: Boolean(_id.entregue),
        dia: _id.dia,
        total,
    }))
}

/**
 * Mensagens de serviço já contadas na franquia (por número de telefone, todas as empresas) no mês do calendário de cada
 * dia, antes dele. Só é consultado quando há texto livre sem cobrança informada pela Meta.
 */
async function serviceUsageBefore(groups: readonly SentGroup[]): Promise<(phoneNumberId: string, dia: string) => number> {
    const pending = groups.filter((group) => !group.registrada && !group.template && group.entregue)
    if (!pending.length) return () => 0
    const phones = [...new Set(pending.map((group) => group.phoneNumberId))]
    const first = pending.reduce((min, group) => (group.dia < min ? group.dia : min), pending[0]!.dia)
    const last = pending.reduce((max, group) => (group.dia > max ? group.dia : max), pending[0]!.dia)
    const rows = (await WhatsAppSentMessage.aggregate([
        {
            $match: {
                phoneNumberId: { $in: phones },
                enviadaEm: { $gte: brDayStart(`${first.slice(0, 7)}-01`), $lt: brDayStart(last) },
                ...notFailed,
                $or: [{ "cobranca.categoria": "SERVICE" }, { cobranca: null, template: false }],
            },
        },
        { $group: { _id: { phone: "$phoneNumberId", dia: { $dateToString: { format: "%Y-%m-%d", date: "$enviadaEm", timezone: "-03:00" } } }, total: { $sum: 1 } } },
    ])) as Array<{ _id: { phone: string; dia: string }; total: number }>
    return (phone, dia) => rows.filter((row) => row._id.phone === phone && row._id.dia < dia && row._id.dia.slice(0, 7) === dia.slice(0, 7)).reduce((sum, row) => sum + row.total, 0)
}

/** Custo estimado da empresa (ou de um número) no período: ponto único da tela, dos limites e do alerta. */
export async function estimateCompanyCost(companyId: string, range: CostRange, numberId?: string | null): Promise<CostEstimate> {
    await dbConnect()
    const groups = await loadSentGroups(companyId, range, numberId)
    if (!groups.length) return emptyEstimate()
    const [entries, serviceUsedBefore] = await Promise.all([loadPricingEntries(), serviceUsageBefore(groups)])
    return estimateCost(groups, { entries, serviceUsedBefore })
}

async function companyNumbers(companyId: string): Promise<IWhatsAppNumber[]> {
    return (await WhatsAppNumber.find({ companyId: new Types.ObjectId(companyId) }).sort({ createdAt: 1 }).lean()) as IWhatsAppNumber[]
}

/** Número escolhido no filtro: precisa ser da empresa (senão 404). */
async function assertCompanyNumber(companyId: string, numberId: string | undefined): Promise<void> {
    if (!numberId) return
    const exists = await WhatsAppNumber.exists({ _id: new Types.ObjectId(numberId), companyId: new Types.ObjectId(companyId) })
    if (!exists) throw new DomainError(404, "Número de WhatsApp não encontrado", "NUMBER_NOT_FOUND")
}

export async function getWhatsAppCosts(ctx: CompanyContext, query: CostsQuery, now = new Date()): Promise<WhatsAppCostsDto> {
    await dbConnect()
    await assertCompanyNumber(ctx.companyId, query.numero)
    const range = costRange(query, now)
    const [estimate, first, limites] = await Promise.all([
        estimateCompanyCost(ctx.companyId, range, query.numero),
        WhatsAppSentMessage.findOne({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ enviadaEm: 1 }).select({ enviadaEm: 1 }).lean(),
        getSpendOverview(ctx.companyId, now),
    ])
    return {
        periodo: { inicio: range.inicio.toISOString(), fim: range.fim.toISOString() },
        numeroId: query.numero ?? null,
        estimado: { custo: fromMicros(estimate.totalMicros), cobraveis: estimate.cobraveis, gratuitas: estimate.gratuitas, aConfirmar: estimate.aConfirmar, semPreco: estimate.semPreco },
        porOrigem: estimate.porOrigem.map((row) => ({ origem: row.origem, rotulo: SEND_ORIGIN_LABELS[row.origem], mensagens: row.mensagens, gratuitas: row.gratuitas, aConfirmar: row.aConfirmar, custo: fromMicros(row.micros) })),
        porCategoria: estimate.porCategoria.map((row) => ({ chave: row.chave, rotulo: categoryLabel(row.chave), mensagens: row.mensagens, custo: fromMicros(row.micros) })),
        registroDesde: first?.enviadaEm ? new Date(first.enviadaEm).toISOString() : null,
        limites,
        podeEditar: ctx.can("settings.whatsapp.costs.edit"),
    }
}

/** Parte da empresa nas mensagens cobráveis do número no período (rateio do número compartilhado). */
async function companyShare(companyId: string, phoneNumberId: string, inicio: Date, fim: Date): Promise<number | null> {
    const filter = { phoneNumberId, enviadaEm: { $gte: inicio, $lt: fim }, "cobranca.cobravel": true }
    const [own, all] = await Promise.all([WhatsAppSentMessage.countDocuments({ ...filter, companyId: new Types.ObjectId(companyId) }), WhatsAppSentMessage.countDocuments(filter)])
    return all > 0 ? own / all : null
}

/**
 * Mensagens do registro do número de telefone (todas as empresas, só contagens) em blocos de 15 minutos — as mesmas que o
 * estimado conta (sem falhas e reações; entregues/lidas ou com cobrança informada). A categoria efetiva sai de
 * `registeredBucketOf`, na mesma regra do estimado.
 */
async function loadRegisteredBuckets(phoneNumberId: string, inicio: Date, fim: Date): Promise<RegisteredBucket[]> {
    const rows = (await WhatsAppSentMessage.aggregate([
        {
            $match: {
                phoneNumberId,
                enviadaEm: { $gte: inicio, $lt: fim },
                ...notFailed,
                $or: [{ cobranca: { $ne: null } }, { status: { $in: ["entregue", "lida"] } }],
            },
        },
        {
            $group: {
                _id: {
                    em: { $dateTrunc: { date: "$enviadaEm", unit: "minute", binSize: 15 } },
                    template: "$template",
                    templateCategoria: "$templateCategoria",
                    registrada: { $ne: [{ $ifNull: ["$cobranca", null] }, null] },
                    categoria: "$cobranca.categoria",
                    cobravel: "$cobranca.cobravel",
                },
                total: { $sum: 1 },
            },
        },
    ])) as Array<{ _id: { em: Date; template?: boolean; templateCategoria?: string | null; registrada?: boolean; categoria?: string | null; cobravel?: boolean | null }; total: number }>
    return rows.map(({ _id, total }) =>
        registeredBucketOf({ em: _id.em, template: Boolean(_id.template), templateCategoria: _id.templateCategoria ?? null, registrada: Boolean(_id.registrada), categoria: _id.categoria ?? null, cobravel: _id.cobravel ?? null, total }),
    )
}

/** Soma a conciliação do número na da empresa; número compartilhado: custo e contagens com o mesmo rateio. */
function addReconciliation(target: ReportReconciliation, source: ReportReconciliation, share: number): void {
    const part = (value: number) => Math.round(value * share)
    target.foraDoRegistro.mensagens += part(source.foraDoRegistro.mensagens)
    target.foraDoRegistro.micros += part(source.foraDoRegistro.micros)
    target.naoCobradas += part(source.naoCobradas)
    for (const [chave, row] of Object.entries(source.porCategoria)) {
        const acc = (target.porCategoria[chave] ??= { mensagens: 0, micros: 0 })
        acc.mensagens += part(row.mensagens)
        acc.micros += part(row.micros)
    }
}

/** "Custo real na Meta" da empresa (ou de um número) no período: soma dos relatórios de cada número, conciliada com o registro. */
export async function getWhatsAppRealCost(ctx: CompanyContext, query: CostsQuery, now = new Date()): Promise<RealCostDto> {
    await dbConnect()
    await assertCompanyNumber(ctx.companyId, query.numero)
    const range = costRange(query, now)
    const consultadoEm = now.toISOString()
    const base = { moeda: "BRL", avisos: [] as string[], parcial: now.getTime() - range.fim.getTime() < DAY_MS, compartilhado: false, consultadoEm, conciliacao: null }
    const unavailable = (motivo: string, avisos: string[] = []): RealCostDto => ({ ...base, avisos, disponivel: false, custo: null, motivo })
    const docs = (await companyNumbers(ctx.companyId)).filter((doc) => !query.numero || String(doc._id) === query.numero)
    if (!docs.length) return unavailable(COST_NO_NUMBERS)
    const first = await WhatsAppSentMessage.findOne({ companyId: new Types.ObjectId(ctx.companyId) }).sort({ enviadaEm: 1 }).select({ enviadaEm: 1 }).lean()
    const hasSends = Boolean(first)
    const reconciliation: ReportReconciliation = { foraDoRegistro: { mensagens: 0, micros: 0 }, naoCobradas: 0, porCategoria: {} }
    const inicio = dayStart(range.inicio)
    const fim = new Date(Math.min(dayStart(range.fim).getTime() + DAY_MS, dayStart(now).getTime() + DAY_MS))
    const avisos = new Set<string>()
    let total = 0
    let compartilhado = false
    for (const doc of docs) {
        const number = credentialsOf(doc)
        if (!number) continue
        if (!number.displayPhoneNumber) {
            avisos.add(COST_NUMBER_WITHOUT_DISPLAY)
            continue
        }
        const report = await numberCostReport(number, inicio, fim, now)
        if ("foraDoLimite" in report) return unavailable(report.foraDoLimite)
        for (const warning of report.warnings) avisos.add(warning)
        const byCategory = reportCostByCategory(report)
        if (!byCategory) return unavailable(report.warnings.includes(PRICING_NO_COST_WARNING) ? PRICING_NO_COST_WARNING : PRICING_MISSING_MESSAGE, [...avisos])
        let cost = Object.values(byCategory).reduce((sum, value) => sum + value, 0)
        let share = 1
        const shared = await isSharedNumber(number)
        // Sem custo, o rateio só serve às contagens da conciliação; sem envios cobráveis para ratear, a parte da empresa é 0.
        if (shared && cost === 0) share = (await companyShare(ctx.companyId, number.phoneNumberId, inicio, fim)) ?? 0
        if (cost > 0 && shared) {
            compartilhado = true
            const companyPart = await companyShare(ctx.companyId, number.phoneNumberId, inicio, fim)
            if (companyPart === null) return unavailable(COST_SHARED_WITHOUT_SENDS, [...avisos])
            avisos.add(SHARED_NUMBER_NOTICE)
            share = companyPart
            cost *= share
        }
        total += cost
        const numberReconciliation = reconcileReport(report, await loadRegisteredBuckets(number.phoneNumberId, inicio, fim), now)
        if (numberReconciliation) addReconciliation(reconciliation, numberReconciliation, share)
    }
    if (!hasSends && total === 0) return unavailable(COST_BEFORE_FIRST_SENDS, [...avisos])
    return {
        ...base,
        avisos: [...avisos],
        compartilhado,
        disponivel: true,
        custo: Math.round(total * 100) / 100,
        motivo: null,
        conciliacao: {
            foraDoRegistro: { mensagens: reconciliation.foraDoRegistro.mensagens, custo: fromMicros(reconciliation.foraDoRegistro.micros) },
            naoCobradas: { mensagens: reconciliation.naoCobradas },
            porCategoria: Object.entries(reconciliation.porCategoria)
                .sort(([, a], [, b]) => b.micros - a.micros || b.mensagens - a.mensagens)
                .map(([chave, row]) => ({ chave, rotulo: categoryLabel(chave), mensagens: row.mensagens, custo: fromMicros(row.micros) })),
            registroDesde: first?.enviadaEm ? new Date(first.enviadaEm).toISOString() : null,
        },
    }
}

