import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign, type CampaignStatus } from "@/lib/db/models/Campaign"
import { CampaignRecipient, type RecipientStatus } from "@/lib/db/models/CampaignRecipient"
import { Client, type IClient } from "@/lib/db/models/Client"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { brasiliaDay } from "@/features/offers/constants"
import { clientsWithOverdueTasks } from "@/features/agenda/services/client-next-step"
import { myPortfolioFilter, openLeads } from "@/features/clients/services/portfolio-service"
import { clientPurchaseStatus, getPurchaseRules, purchaseStatusFilter, usesRiskBand } from "@/features/clients/services/purchase-status-service"
import { importanceOf } from "@/features/client-importance/utils/importance"
import { activeClassificador } from "@/features/classificador/services/settings-store"
import { getReturnSettings } from "@/features/portfolios/services/settings-service"
import { DEFAULT_REPURCHASE } from "@/features/classificador/constants"
import { repurchaseFor } from "@/features/classificador/engine/scoring"
import { contactReference, returnBadgeDays, warningFilter } from "@/features/portfolios/utils/return-rule"
import { getVisitSettings } from "@/features/visits/services/visit-settings-service"
import { overdueVisitFilter, visitCycleState } from "@/features/visits/utils/visit-cycle"
import { WHO_TO_SERVE_LIMIT, WHO_TO_SERVE_SCAN_LIMIT } from "../constants"
import type { WhoToServeItemDto, WhoToServeResponse } from "../types"
import { compareWhoToServe, whoToServeReasons } from "../utils/who-to-serve-reasons"

/**
 * "Quem atender hoje" do Meu dia (issue #90): clientes da carteira da pessoa (`subjectId`, com as coberturas
 * de hoje, nas filiais do escopo) com ao menos um motivo — tarefa atrasada (dela), visita vencida (com Visitas
 * ligado, issue #51), Em risco, perto de voltar
 * ao Bolsão, momento de recompra (pelo ritmo de compra do cliente; com o Classificador ligado, também o rótulo
 * dele) e indicado pelo Agente Classificador (só com ele ligado).
 * A ordem sai de `compareWhoToServe`; a tela mostra os primeiros e o total.
 */

type Filter = Record<string, unknown>

export const whoToServeForbidden = () => new DomainError(403, "Você não tem permissão para ver a Minha carteira", "MY_DAY_PORTFOLIO_FORBIDDEN")

/** Campanhas em andamento: os indicados delas ainda valem como motivo. */
const RUNNING_CAMPAIGN_STATUSES: CampaignStatus[] = ["em_disparo", "pausada", "ativa"]
const DROPPED_RECIPIENT_STATUSES: RecipientStatus[] = ["falha", "cancelado", "excluido"]

/** Clientes indicados pelo Classificador (motivo congelado na aprovação) em campanhas em andamento da empresa. */
export async function indicatedClientIds(companyId: string): Promise<Types.ObjectId[]> {
    const company = new Types.ObjectId(companyId)
    const campaigns = await Campaign.find({ companyId: company, status: { $in: RUNNING_CAMPAIGN_STATUSES } }).select("_id").lean()
    if (!campaigns.length) return []
    return (await CampaignRecipient.distinct("clientId", {
        companyId: company,
        campaignId: { $in: campaigns.map((campaign) => campaign._id) },
        "classificador.motivo": { $ne: null },
        status: { $nin: DROPPED_RECIPIENT_STATUSES },
    })) as Types.ObjectId[]
}

type Row = Pick<IClient, "_id" | "razaoSocial" | "nomeFantasia" | "cidade" | "uf" | "filialId" | "vendedorId" | "ultimaCompraEm" | "carteiraContatoEm" | "ultimaVisitaEm" | "localizacao" | "importancia" | "classificador" | "frequenciaCompra12mDias" | "frequenciaCompra24mDias">

const DAY_MS = 86_400_000
const ROW_FIELDS = "_id razaoSocial nomeFantasia cidade uf filialId vendedorId ultimaCompraEm carteiraContatoEm ultimaVisitaEm localizacao importancia classificador frequenciaCompra12mDias frequenciaCompra24mDias"
/** Prioridade dentro de um motivo: importância (Alta → Sem compra) e a compra mais antiga (índice da carteira). */
const BY_IMPORTANCE: Record<string, 1 | -1> = { "importancia.ordem": 1, ultimaCompraEm: 1, _id: 1 }

/** Ritmo de compra do cliente: frequência média de 12 meses ou, sem ela, a de 24 meses. */
const rhythmOf = (client: Pick<IClient, "frequenciaCompra12mDias" | "frequenciaCompra24mDias">) => (client.frequenciaCompra12mDias && client.frequenciaCompra12mDias > 0 ? client.frequenciaCompra12mDias : (client.frequenciaCompra24mDias ?? null))

/**
 * "Momento de recompra" (issue #90), sem depender do Agente Classificador: a compra mais recente está no prazo da
 * frequência média do cliente (± a tolerância padrão da recompra, 20%) e não houve compra desde então.
 */
export function isRepurchaseMoment(client: Pick<IClient, "ultimaCompraEm" | "frequenciaCompra12mDias" | "frequenciaCompra24mDias">, now: Date): boolean {
    return repurchaseFor({ ultimaCompraEm: client.ultimaCompraEm ?? null, frequenciaDias: rhythmOf(client), tolerancia: DEFAULT_REPURCHASE.tolerancia, now }).status === "momento"
}

/** Filtro Mongo aproximado do momento de recompra (a regra exata é `isRepurchaseMoment`, aplicada na leitura). */
export function repurchaseMomentFilter(now: Date): Filter {
    const rhythm = { $cond: [{ $gt: ["$frequenciaCompra12mDias", 0] }, "$frequenciaCompra12mDias", "$frequenciaCompra24mDias"] }
    const bound = (factor: number) => ({ $subtract: [now, { $multiply: ["$$f", factor * DAY_MS] }] })
    const tolerance = DEFAULT_REPURCHASE.tolerancia / 100
    return {
        ultimaCompraEm: { $ne: null },
        $expr: { $let: { vars: { f: rhythm }, in: { $and: [{ $gt: ["$$f", 0] }, { $gte: ["$ultimaCompraEm", bound(1 + tolerance + 1 / 30)] }, { $lte: ["$ultimaCompraEm", bound(1 - tolerance - 1 / 30)] }] } } },
    }
}

export async function listWhoToServe(ctx: CompanyContext, now: Date = new Date(), limit = WHO_TO_SERVE_LIMIT): Promise<WhoToServeResponse> {
    await dbConnect()
    if (!ctx.can("clients.portfolio")) throw whoToServeForbidden()
    const today = brasiliaDay(now)
    const [base, rules, returnSettings, classificador, overdue, visits] = await Promise.all([
        myPortfolioFilter(ctx),
        getPurchaseRules(ctx.companyId),
        getReturnSettings(ctx.companyId),
        activeClassificador(ctx.companyId),
        clientsWithOverdueTasks(ctx, "minha", today),
        getVisitSettings(ctx.companyId),
    ])
    const indicated = classificador ? await indicatedClientIds(ctx.companyId) : []
    const riskBand = usesRiskBand(rules)
    const warning = warningFilter(returnSettings, now)

    // Um trecho por motivo. Tarefa atrasada e indicados são listas fechadas de ids (lidas inteiras); os demais
    // vêm em ordem de prioridade (importância e compra mais antiga) até o limite de leitura de cada trecho.
    const segments: Array<{ filter: Filter; capped: boolean }> = []
    if (overdue.length) segments.push({ filter: { _id: { $in: overdue } }, capped: false })
    if (indicated.length) segments.push({ filter: { _id: { $in: indicated } }, capped: false })
    // Visitas e check-in (issue #51): ciclo de visita vencido ou nunca visitado, só com Visitas ligado.
    if (visits.ativo) segments.push({ filter: overdueVisitFilter(visits.ciclo, now), capped: true })
    if (riskBand) segments.push({ filter: purchaseStatusFilter(rules, ["em_risco"], now), capped: true })
    if (warning) segments.push({ filter: { vendedorId: { $ne: null }, ...warning }, capped: true })
    segments.push({ filter: repurchaseMomentFilter(now), capped: true })
    if (classificador) segments.push({ filter: { "classificador.recompra": "momento" }, capped: true })

    const found = await Promise.all(
        segments.map(({ filter, capped }) => {
            const query = Client.find({ $and: [base, filter] }).select(ROW_FIELDS).sort(BY_IMPORTANCE)
            return (capped ? query.limit(WHO_TO_SERVE_SCAN_LIMIT) : query).lean() as Promise<Row[]>
        }),
    )
    const unique = new Map<string, Row>()
    for (const list of found) for (const row of list) if (!unique.has(String(row._id))) unique.set(String(row._id), row)
    const rows = [...unique.values()]
    const truncated = segments.some((segment, index) => segment.capped && found[index]!.length >= WHO_TO_SERVE_SCAN_LIMIT)
    const where = { $and: [base, { $or: segments.map((segment) => segment.filter) }] }
    const overdueSet = new Set(overdue.map(String))
    const indicatedSet = new Set(indicated.map(String))

    const ranked = rows
        .map((client) => {
            const id = String(client._id)
            const cycle = visits.ativo ? visitCycleState(client.ultimaVisitaEm, client.importancia?.nivel, visits.ciclo, now) : null
            const motivos = whoToServeReasons({
                tarefaAtrasada: overdueSet.has(id),
                visitaVencida: cycle?.vencida ? { dias: cycle.vencidaHaDias } : null,
                emRisco: riskBand && clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm, now).status === "em_risco",
                voltaAoBolsaoEm: client.vendedorId && client.carteiraContatoEm ? returnBadgeDays(contactReference(client.carteiraContatoEm, client.ultimaCompraEm), returnSettings, now) : null,
                momentoRecompra: isRepurchaseMoment(client, now) || (Boolean(classificador) && client.classificador?.recompra === "momento"),
                indicadoClassificador: indicatedSet.has(id),
            })
            return { client, motivos, importancia: importanceOf(client.importancia), ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null, razaoSocial: client.razaoSocial }
        })
        .filter((item) => item.motivos.length > 0)
        .sort(compareWhoToServe)

    const page = ranked.slice(0, limit)
    const [branches, leads] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, _id: { $in: page.flatMap((item) => (item.client.filialId ? [item.client.filialId] : [])) } }).select("nome").lean(),
        openLeads(ctx.companyId, page.map((item) => item.client._id as Types.ObjectId)),
    ])
    const branchNames = new Map(branches.map((branch) => [String(branch._id), branch.nome as string]))
    const itens: WhoToServeItemDto[] = page.map(({ client, motivos, importancia, ultimaCompraEm }) => ({
        id: String(client._id),
        razaoSocial: client.razaoSocial,
        nomeFantasia: client.nomeFantasia ?? null,
        cidade: client.cidade ?? "",
        uf: client.uf ?? "",
        filialNome: client.filialId ? (branchNames.get(String(client.filialId)) ?? null) : null,
        importancia,
        ultimaCompraEm,
        leadId: leads.get(String(client._id))?.id ?? null,
        motivos,
        localizacao: client.localizacao ? { latitude: client.localizacao.latitude, longitude: client.localizacao.longitude } : null,
    }))
    // Algum trecho chegou ao limite de leitura: o total vem da contagem do filtro (pode incluir quem perdeu o motivo na leitura).
    const total = truncated ? await Client.countDocuments(where) : ranked.length
    return { itens, total }
}
