import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import type { CompanyContext } from "@/lib/auth/context"
import { INDICATION_REASONS, NO_CLASS, NO_CLASS_LABEL, type IndicationReason } from "../constants"
import type { ResultsQuery } from "../schemas"
import type { IndicationResultsDto, ResponseRate } from "../types"

/**
 * Agente Classificador › Resultado (`classificador.results`): para cada campanha aprovada no período, a taxa
 * de resposta dos destinatários INDICADOS × NÃO indicados (diferença em pontos percentuais) e o
 * detalhe por motivo e por classe. Usa a classe e o motivo CONGELADOS na aprovação e respeita as
 * filiais de quem vê (filial do cliente congelada junto). Base da taxa: destinatários com envio.
 */

const DAY_MS = 86_400_000
const DEFAULT_DAYS = 90

/** Período `yyyy-MM-dd` (Brasília); sem datas, os últimos 90 dias. */
export function resultsPeriod(query: Pick<ResultsQuery, "de" | "ate">, now: Date = new Date()): { inicio: Date; fim: Date; de: string; ate: string } {
    const ate = query.ate ?? new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
    const de = query.de ?? new Date(new Date(`${ate}T12:00:00Z`).getTime() - DEFAULT_DAYS * DAY_MS).toISOString().slice(0, 10)
    return { inicio: new Date(`${de}T03:00:00Z`), fim: new Date(new Date(`${ate}T03:00:00Z`).getTime() + DAY_MS - 1), de, ate }
}

const rate = (enviados: number, respostas: number): ResponseRate => ({ enviados, respostas, taxa: enviados ? respostas / enviados : null })

export interface FrozenRecipient {
    campaignId: string
    motivo: string | null
    classeNome: string | null
    classeCor: string | null
    classeId: string | null
    respondeu: boolean
}

/** Agregação PURA sobre os destinatários com envio (já filtrados por escopo, motivo e classe). */
export function aggregateResults(recipients: readonly FrozenRecipient[]) {
    const byCampaign = new Map<string, { ind: [number, number]; non: [number, number] }>()
    const byReason = new Map<string, [number, number]>()
    const byClass = new Map<string, { nome: string; cor: string; count: [number, number] }>()
    for (const recipient of recipients) {
        const entry = byCampaign.get(recipient.campaignId) ?? { ind: [0, 0], non: [0, 0] }
        const bucket = recipient.motivo ? entry.ind : entry.non
        bucket[0] += 1
        if (recipient.respondeu) bucket[1] += 1
        byCampaign.set(recipient.campaignId, entry)
        if (recipient.motivo) {
            const reason = byReason.get(recipient.motivo) ?? [0, 0]
            reason[0] += 1
            if (recipient.respondeu) reason[1] += 1
            byReason.set(recipient.motivo, reason)
        }
        const key = recipient.classeId ?? NO_CLASS
        const klass = byClass.get(key) ?? { nome: recipient.classeNome ?? NO_CLASS_LABEL, cor: recipient.classeCor ?? "cinza", count: [0, 0] as [number, number] }
        klass.count[0] += 1
        if (recipient.respondeu) klass.count[1] += 1
        byClass.set(key, klass)
    }
    return {
        campanhas: new Map(
            [...byCampaign].map(([id, entry]) => {
                const indicados = rate(...entry.ind)
                const naoIndicados = rate(...entry.non)
                const diferencaPp = indicados.taxa !== null && naoIndicados.taxa !== null ? Math.round((indicados.taxa - naoIndicados.taxa) * 1000) / 10 : null
                return [id, { indicados, naoIndicados, diferencaPp }]
            }),
        ),
        porMotivo: INDICATION_REASONS.filter((reason) => byReason.has(reason)).map((motivo) => ({ motivo: motivo as IndicationReason, ...rate(...byReason.get(motivo)!) })),
        porClasse: [...byClass.values()].map((item) => ({ nome: item.nome, cor: item.cor, ...rate(...item.count) })),
    }
}

const APPROVAL_ACTIONS = ["aprovar", "autoaprovar"]

function approvedAt(history: Array<{ acao: string; em: Date }> | undefined): Date | null {
    const dates = (history ?? []).filter((item) => APPROVAL_ACTIONS.includes(item.acao)).map((item) => new Date(item.em).getTime())
    return dates.length ? new Date(Math.max(...dates)) : null
}

export async function getIndicationResults(ctx: CompanyContext, query: ResultsQuery, now: Date = new Date()): Promise<IndicationResultsDto> {
    await dbConnect()
    const period = resultsPeriod(query, now)
    const companyId = new Types.ObjectId(ctx.companyId)
    // Data de aprovação = a última entrada de aprovação (comum ou autoaprovação) do histórico.
    const campaignFilter: Record<string, unknown> = { companyId, aprovacao: { $elemMatch: { acao: { $in: APPROVAL_ACTIONS }, em: { $gte: period.inicio, $lte: period.fim } } } }
    if (query.campanha?.length) campaignFilter._id = { $in: query.campanha.map((id) => new Types.ObjectId(id)) }
    const found = (await Campaign.find(campaignFilter).select("_id codigo nome aprovacao").lean()) as Array<{ _id: Types.ObjectId; codigo: string; nome: string; aprovacao?: Array<{ acao: string; em: Date }> }>
    const campaigns = found
        .map((campaign) => ({ ...campaign, aprovadaEm: approvedAt(campaign.aprovacao) }))
        .sort((a, b) => (b.aprovadaEm?.getTime() ?? 0) - (a.aprovadaEm?.getTime() ?? 0))
    if (!campaigns.length) return { campanhas: [], porMotivo: [], porClasse: [], periodo: { de: period.de, ate: period.ate } }
    const recipientFilter: Record<string, unknown> = { companyId, campaignId: { $in: campaigns.map((item) => item._id) }, classificador: { $ne: null }, enviadoEm: { $ne: null } }
    const scope = await ctx.scope("classificador.results")
    const filial = scope.allowed ? scope.dimensions.filial : undefined
    if (!scope.allowed) return { campanhas: [], porMotivo: [], porClasse: [], periodo: { de: period.de, ate: period.ate } }
    if (filial && filial.kind === "values") recipientFilter["classificador.filialId"] = { $in: filial.values.filter((value): value is string => typeof value === "string").map((value) => new Types.ObjectId(value)) }
    const rows = (await CampaignRecipient.find(recipientFilter).select("campaignId respondeuEm classificador").lean()) as Array<{
        campaignId: Types.ObjectId
        respondeuEm?: Date | null
        classificador?: { motivo?: string | null; classeId?: Types.ObjectId | null; classeNome?: string | null; classeCor?: string | null } | null
    }>
    const recipients: FrozenRecipient[] = rows
        .map((row) => ({
            campaignId: String(row.campaignId),
            motivo: row.classificador?.motivo ?? null,
            classeId: row.classificador?.classeId ? String(row.classificador.classeId) : null,
            classeNome: row.classificador?.classeNome ?? null,
            classeCor: row.classificador?.classeCor ?? null,
            respondeu: Boolean(row.respondeuEm),
        }))
        .filter((row) => !query.classe?.length || query.classe.includes(row.classeId ?? NO_CLASS) || query.classe.includes(row.classeNome ?? ""))
    // Só campanhas com indicação: quem nunca indicou ninguém fica de fora do comparativo.
    const withIndication = new Set(recipients.filter((row) => row.motivo).map((row) => row.campaignId))
    const scoped = recipients.filter((row) => withIndication.has(row.campaignId) && (!query.motivo?.length || !row.motivo || query.motivo.includes(row.motivo as IndicationReason)))
    const aggregated = aggregateResults(scoped)
    return {
        campanhas: campaigns
            .filter((campaign) => aggregated.campanhas.has(String(campaign._id)))
            .map((campaign) => ({ id: String(campaign._id), codigo: campaign.codigo, nome: campaign.nome, aprovadaEm: campaign.aprovadaEm ? campaign.aprovadaEm.toISOString() : null, ...aggregated.campanhas.get(String(campaign._id))! })),
        porMotivo: aggregated.porMotivo,
        porClasse: aggregated.porClasse,
        periodo: { de: period.de, ate: period.ate },
    }
}
