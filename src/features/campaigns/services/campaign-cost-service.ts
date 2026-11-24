import { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import { DomainError } from "@/lib/auth/company-route"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { WhatsAppNumber } from "@/lib/db/models/WhatsAppNumber"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { loggerFor } from "@/lib/logger"
import { loadNumber, type NumberCredentials } from "@/features/whatsapp/numbers/credentials"
import { fetchPricingAnalytics, type PricingReport } from "@/features/whatsapp/meta/pricing-analytics"
import { PRICING_MISSING_MESSAGE, type PricingPoint } from "@/features/whatsapp/meta/pricing-analytics"
import type { CampaignCostDto } from "../types"
import { shareCampaignCost } from "../utils/cost-share"
import { findCampaign } from "./campaign-service"

/**
 * Custo real da campanha (D-44, ZC-37): `pricing_analytics` da WABA do número de envio no período do disparo, rateado
 * pelos entregues cobráveis da campanha (`CampaignRecipient.cobranca`, do `pricing` do webhook de status). Consultado sob
 * demanda (sem cache); não existe custo estimado. Cópia da origem, com a Graph API no lugar do orquestrador.
 */

export const COST_UNAVAILABLE_MESSAGE = "Não foi possível obter o custo real na Meta."
export const COST_BEFORE_SENDING = "O custo aparece depois dos primeiros envios."
export const COST_NUMBER_REMOVED = "O número de envio da campanha foi removido: a Meta não pode ser consultada."
export const COST_NUMBER_WITHOUT_DISPLAY = "O número de envio ainda não tem o número de exibição lido na Meta: atualize os dados do número em Configurações › WhatsApp."
const DAY_MS = 86_400_000

const empty = (motivo: string): CampaignCostDto => ({ disponivel: false, motivo, custo: null, moeda: "BRL", porCategoria: [], parcial: false, compartilhado: false, periodo: null, avisos: [] })

/** Início do dia em Brasília (o relatório DAILY agrupa por dia). */
export const dayStart = (date: Date) => {
    const local = new Date(date.getTime() - 3 * 3_600_000)
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 3 * 3_600_000)
}

/** Período do relatório da campanha: do dia do primeiro envio ao fim do dia da conclusão (ou de hoje). */
export function campaignCostRange(disparo: Pick<ICampaign["disparo"], "iniciadoEm" | "concluidoEm">, now: Date): { inicio: Date; fim: Date } {
    const inicio = dayStart(new Date(disparo.iniciadoEm!))
    const fimReal = disparo.concluidoEm ? new Date(disparo.concluidoEm) : now
    return { inicio, fim: new Date(Math.min(dayStart(fimReal).getTime() + DAY_MS, dayStart(now).getTime() + DAY_MS)) }
}

/** A Meta consolida os valores em algumas horas: em andamento ou concluída há menos de 24 h. */
export const isPartial = (disparo: Pick<ICampaign["disparo"], "concluidoEm">, now: Date) => !disparo.concluidoEm || now.getTime() - new Date(disparo.concluidoEm).getTime() < DAY_MS

/**
 * Entregues cobráveis por categoria, por campanha: destinatário entregue ou lido com `cobranca.cobravel`. Destinatário
 * anterior ao registro da cobrança (sem `cobranca`) conta na categoria do template da campanha.
 */
export async function billableByCampaign(companyId: string, campaigns: ReadonlyArray<Pick<ICampaign, "_id" | "template">>): Promise<Map<string, Record<string, number>>> {
    const result = new Map<string, Record<string, number>>()
    if (!campaigns.length) return result
    const fallback = new Map(campaigns.map((campaign) => [String(campaign._id), String((campaign.template as { categoria?: string } | null)?.categoria ?? "MARKETING").toUpperCase()]))
    const rows = (await CampaignRecipient.aggregate([
        { $match: { companyId: new Types.ObjectId(companyId), campaignId: { $in: campaigns.map((campaign) => campaign._id) }, status: { $in: ["entregue", "lida"] } } },
        { $group: { _id: { campaignId: "$campaignId", categoria: "$cobranca.categoria", cobravel: "$cobranca.cobravel", registrada: { $ne: [{ $ifNull: ["$cobranca", null] }, null] } }, total: { $sum: 1 } } },
    ])) as Array<{ _id: { campaignId: Types.ObjectId; categoria: string | null; cobravel: boolean | null; registrada: boolean }; total: number }>
    for (const row of rows) {
        const id = String(row._id.campaignId)
        if (row._id.registrada && !row._id.cobravel) continue
        const categoria = row._id.registrada ? (row._id.categoria ?? fallback.get(id) ?? "MARKETING") : (fallback.get(id) ?? "MARKETING")
        const current = result.get(id) ?? {}
        current[categoria] = (current[categoria] ?? 0) + row.total
        result.set(id, current)
    }
    return result
}

/** O mesmo Phone ID cadastrado em outra empresa: custo médio por mensagem (o número é compartilhado). */
export async function isSharedNumber(number: Pick<NumberCredentials, "companyId" | "phoneNumberId">): Promise<boolean> {
    return Boolean(await WhatsAppNumber.exists({ phoneNumberId: number.phoneNumberId, companyId: { $ne: new Types.ObjectId(number.companyId) } }))
}

/** Relatório da Meta do número no período; falha da Graph → 502 `COST_REPORT_UNAVAILABLE`. */
export async function numberCostReport(number: NumberCredentials, inicio: Date, fim: Date, now: Date): Promise<PricingReport | { foraDoLimite: string }> {
    const result = await fetchPricingAnalytics({ wabaId: number.wabaId, token: number.accessToken, displayPhoneNumber: number.displayPhoneNumber ?? "", start: inicio, end: fim, now })
    if (result.ok) return result.report
    if (result.reason === "out_of_range") return { foraDoLimite: result.message }
    loggerFor({ companyId: number.companyId }).warn({ numberId: number.id, code: result.error.code, httpStatus: result.error.httpStatus }, "[campaigns] Custo real indisponível na Meta")
    throw new DomainError(502, COST_UNAVAILABLE_MESSAGE, "COST_REPORT_UNAVAILABLE")
}

export function confirmedCampaignCost(billable: Record<string, number>, points: PricingPoint[], warnings: string[]) {
    if (!points.length || warnings.includes(PRICING_MISSING_MESSAGE)) return null
    const priced = points.flatMap((point) => point.cost === null ? [] : [{ ...point, cost: point.cost }])
    if (!priced.length || Object.entries(billable).some(([category, count]) => count > 0 && (
        !priced.some((point) => point.pricingCategory?.toUpperCase() === category && point.volume > 0) ||
        points.some((point) => point.cost === null && (!point.pricingCategory || point.pricingCategory.toUpperCase() === category))
    ))) return null
    return shareCampaignCost(billable, priced)
}

export async function getCampaignCost(ctx: CompanyContext, id: string, now = new Date()): Promise<CampaignCostDto> {
    const campaign = await findCampaign(ctx, id)
    const d = campaign.disparo
    if (!d?.iniciadoEm) return empty(COST_BEFORE_SENDING)
    const number = await loadNumber(ctx.companyId, campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null)
    if (!number) return empty(COST_NUMBER_REMOVED)
    if (!number.displayPhoneNumber) return empty(COST_NUMBER_WITHOUT_DISPLAY)
    const { inicio, fim } = campaignCostRange(d, now)
    const [report, billable, compartilhado] = await Promise.all([numberCostReport(number, inicio, fim, now), billableByCampaign(ctx.companyId, [campaign]), isSharedNumber(number)])
    if ("foraDoLimite" in report) return empty(report.foraDoLimite)
    const confirmed = confirmedCampaignCost(billable.get(String(campaign._id)) ?? {}, report.points, report.warnings)
    if (!confirmed || !report.currency) return { ...empty(report.warnings[0] ?? PRICING_MISSING_MESSAGE), avisos: report.warnings }
    const { custo, porCategoria } = confirmed
    return {
        disponivel: true,
        motivo: null,
        custo,
        moeda: report.currency,
        porCategoria,
        parcial: isPartial(d, now),
        compartilhado,
        periodo: { inicio: inicio.toISOString(), fim: fim.toISOString() },
        avisos: report.warnings,
    }
}
