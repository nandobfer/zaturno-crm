import { Types, type ClientSession } from "mongoose"
import { Lead, type ILead, type ILeadMarketingOrigin, type ILeadOriginEntry } from "@/lib/db/models/Lead"
import { MarketingInteraction, type IMarketingInteraction, type IMarketingReference } from "@/lib/db/models/MarketingInteraction"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { findScopedLead, leadScopeFilter } from "@/features/funnel/services/lead-access"
import { INTERACTION_CHANNEL_LABELS, INTERACTION_SOURCE_LABELS, ORIGIN_LABELS, type OriginClass } from "../constants"
import type { MarketingLeadFilter } from "../schemas"
import type { LeadJourneyDto, LeadOriginBadgeDto, MarketingInteractionDto, OriginReferenceDto } from "../types"
import { activeConditions, isExpired, type RetentionPolicy } from "../utils/expiration"
import { summarizeJourney, visibleClass, type OriginSnapshot } from "../utils/origin"
import { assertMarketing, canViewMarketing } from "./access"
import { getRetentionPolicy } from "./policy-service"

/** Leitura da jornada: tudo o que venceu, foi revogado ou eliminado some aqui, mesmo antes da limpeza. */

const JOURNEY_PATHS = { marco: "ocorridaEm", venceEm: "venceEm", versao: "politicaVersao" }
const AUTHORIZATION_PATHS = { marco: "autorizacao.manifestadaEm", venceEm: "autorizacao.validaAte", versao: "autorizacao.politicaVersao" }

export function visibleInteractions(policy: RetentionPolicy, now: Date): Record<string, unknown>[] {
    return [{ bloqueadaEm: null }, ...activeConditions(policy, "retencaoJornada", JOURNEY_PATHS, now), ...activeConditions(policy, "validadeAutorizacao", AUTHORIZATION_PATHS, now)]
}

const referenceName = (value: IMarketingReference | null | undefined, fallback: string) => (value ? value.nome || fallback : null)

export function toInteractionDto(doc: IMarketingInteraction, now = new Date()): MarketingInteractionDto {
    return {
        id: String(doc._id),
        classificacao: doc.classificacao,
        label: ORIGIN_LABELS[doc.classificacao],
        natureza: doc.natureza,
        titulo: doc.titulo,
        canal: INTERACTION_CHANNEL_LABELS[doc.canal],
        fonte: doc.fonte === "outra" ? (doc.web?.origem ?? "Link de campanha") : INTERACTION_SOURCE_LABELS[doc.fonte],
        campanha: referenceName(doc.campanha, "Campanha sem nome"),
        conjunto: referenceName(doc.conjunto, "Conjunto sem nome"),
        anuncio: referenceName(doc.anuncio, "Anúncio sem nome"),
        formulario: referenceName(doc.formulario, "Formulário sem nome"),
        pagina: doc.pagina ?? null,
        plataforma: doc.plataforma ?? null,
        site: doc.web?.siteNome ?? null,
        origem: doc.web?.origem ?? null,
        meio: doc.web?.meio ?? null,
        termo: doc.web?.termo ?? null,
        conteudo: doc.web?.conteudo ?? null,
        vinculoEm: doc.vinculo && doc.vinculo.validaAte > now ? doc.vinculo.em.toISOString() : null,
        ocorridaEm: doc.ocorridaEm.toISOString(),
    }
}

function toEntry(doc: IMarketingInteraction): ILeadOriginEntry {
    return {
        classificacao: doc.classificacao,
        interacaoId: doc._id,
        em: doc.ocorridaEm,
        jornada: { marco: doc.ocorridaEm, venceEm: doc.venceEm, versao: doc.politicaVersao },
        autorizacao: { marco: doc.autorizacao.manifestadaEm, venceEm: doc.autorizacao.validaAte, versao: doc.autorizacao.politicaVersao },
    }
}

const sameEntry = (a: ILeadOriginEntry | null | undefined, b: ILeadOriginEntry | null) =>
    (a?.classificacao ?? null) === (b?.classificacao ?? null) && String(a?.interacaoId ?? "") === String(b?.interacaoId ?? "") && (a?.jornada?.venceEm?.getTime() ?? 0) === (b?.jornada?.venceEm.getTime() ?? 0)

const MAX_REFRESH_ATTEMPTS = 5

/**
 * Recalcula o resumo do lead pelas interações disponíveis. A aquisição que venceu ou foi bloqueada vira só a classe
 * (desconhecida ou restrita): uma interação posterior nunca toma o lugar dela. Devolve o lead quando algo mudou.
 *
 * Só grava sobre a revisão lida ANTES das interações; se outro recálculo passou na frente, lê tudo de novo. A revisão
 * sobe mesmo sem mudança, para derrubar um recálculo que tenha lido interações já apagadas.
 */
export async function refreshLeadOrigin(companyId: string, leadId: Types.ObjectId, options: { session?: ClientSession; now?: Date; policy?: RetentionPolicy } = {}): Promise<ILead | null> {
    const now = options.now ?? new Date()
    const policy = options.policy ?? (await getRetentionPolicy())
    const { session } = options
    const company = new Types.ObjectId(companyId)
    for (let attempt = 0; attempt < MAX_REFRESH_ATTEMPTS; attempt++) {
        const lead = (await Lead.findOne({ _id: leadId, companyId: company }, null, { session }).lean()) as ILead | null
        if (!lead) return null
        const next = await computeOrigin(company, lead, policy, now, session)
        const current = lead.origemMarketing
        const changed = !(sameEntry(current?.aquisicao, next.aquisicao) && sameEntry(current?.primeira, next.primeira) && sameEntry(current?.ultima, next.ultima))
        const result = await Lead.updateOne(
            { _id: leadId, companyId: company, origemMarketingRevisao: lead.origemMarketingRevisao ?? null },
            { ...(changed ? { $set: { origemMarketing: next } } : {}), $inc: { origemMarketingRevisao: 1 } },
            { session },
        )
        if (result.matchedCount > 0) return changed ? { ...lead, origemMarketing: next } : null
    }
    throw new Error("Resumo da origem do lead em disputa: o recálculo fica para a próxima tentativa")
}

async function computeOrigin(company: Types.ObjectId, lead: ILead, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<ILeadMarketingOrigin> {
    const docs = (await MarketingInteraction.find({ companyId: company, leadId: lead._id, $and: visibleInteractions(policy, now) }, null, { session }).lean()) as IMarketingInteraction[]
    const summary = summarizeJourney(docs.map((doc) => ({ id: String(doc._id), classificacao: doc.classificacao, natureza: doc.natureza, ocorridaEm: doc.ocorridaEm, doc })))
    const previous = lead.origemMarketing?.aquisicao ?? null
    let aquisicao = summary.aquisicao ? toEntry(summary.aquisicao.doc) : previous
    if (!summary.aquisicao && previous?.interacaoId) {
        const hidden = (await MarketingInteraction.findOne({ _id: previous.interacaoId, companyId: company }, null, { session }).lean()) as IMarketingInteraction | null
        const retained = hidden && !isExpired(policy, "retencaoJornada", { marco: hidden.ocorridaEm, venceEm: hidden.venceEm, versao: hidden.politicaVersao }, now)
        aquisicao = { classificacao: retained ? "restrita" : "desconhecida", interacaoId: null, em: previous.em, jornada: null, autorizacao: null }
    }
    return { aquisicao, primeira: summary.primeira ? toEntry(summary.primeira.doc) : null, ultima: summary.ultima ? toEntry(summary.ultima.doc) : null }
}

const snapshot = (entry: ILeadOriginEntry): OriginSnapshot => ({ ...entry, interacaoId: entry.interacaoId ? String(entry.interacaoId) : null })

/** Selo do lead: a aquisição. `null` = o lead nunca passou pelo Marketing (sem selo). */
export function originBadge(lead: Pick<ILead, "origemMarketing">, policy: RetentionPolicy, now: Date): LeadOriginBadgeDto | null {
    if (!lead.origemMarketing) return null
    const classificacao = visibleClass(lead.origemMarketing.aquisicao ? snapshot(lead.origemMarketing.aquisicao) : null, policy, now)
    return { classificacao, label: ORIGIN_LABELS[classificacao] }
}

/** Selo de uma lista de leads, com uma leitura só da política; sem `marketing.view`, nenhum. */
export async function originBadges(ctx: Pick<CompanyContext, "can">, leads: readonly Pick<ILead, "_id" | "origemMarketing">[], now = new Date()): Promise<Map<string, LeadOriginBadgeDto>> {
    const badges = new Map<string, LeadOriginBadgeDto>()
    if (!canViewMarketing(ctx) || !leads.some((lead) => lead.origemMarketing)) return badges
    const policy = await getRetentionPolicy()
    for (const lead of leads) {
        const badge = originBadge(lead, policy, now)
        if (badge) badges.set(String(lead._id), badge)
    }
    return badges
}

export async function getLeadJourney(ctx: CompanyContext, leadId: string, { page, limit }: { page: number; limit: number }, now = new Date()): Promise<LeadJourneyDto> {
    assertMarketing(ctx, "marketing.view")
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    const policy = await getRetentionPolicy()
    const where = { companyId: new Types.ObjectId(ctx.companyId), leadId: lead._id, $and: visibleInteractions(policy, now) }
    const [docs, total, linked] = await Promise.all([
        MarketingInteraction.find(where).sort({ ocorridaEm: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean() as Promise<IMarketingInteraction[]>,
        MarketingInteraction.countDocuments(where),
        MarketingInteraction.findOne({ ...where, "vinculo.validaAte": { $gt: now } }).sort({ "vinculo.em": -1 }).lean() as Promise<IMarketingInteraction | null>,
    ])
    const ids = [lead.origemMarketing?.primeira?.interacaoId, lead.origemMarketing?.ultima?.interacaoId].filter((id): id is Types.ObjectId => Boolean(id))
    const edges = ids.length ? ((await MarketingInteraction.find({ ...where, _id: { $in: ids } }).lean()) as IMarketingInteraction[]) : []
    const edge = (id: Types.ObjectId | null | undefined) => {
        const doc = id ? edges.find((item) => String(item._id) === String(id)) : undefined
        return doc ? toInteractionDto(doc, now) : null
    }
    const classificacao = visibleClass(lead.origemMarketing?.aquisicao ? snapshot(lead.origemMarketing.aquisicao) : null, policy, now)
    return {
        aquisicao: { classificacao, label: ORIGIN_LABELS[classificacao], em: lead.origemMarketing?.aquisicao?.em.toISOString() ?? null },
        primeira: edge(lead.origemMarketing?.primeira?.interacaoId),
        ultima: edge(lead.origemMarketing?.ultima?.interacaoId),
        vinculoSite: linked?.vinculo ? { site: linked.web?.siteNome ?? null, em: linked.vinculo.em.toISOString() } : null,
        interacoes: docs.map((doc) => toInteractionDto(doc, now)),
        page,
        limit,
        total,
    }
}

/** Campanha que só tem nome (UTM sem `utm_id`): o filtro usa o próprio nome, com este prefixo (ZC-94). */
const BY_NAME = "nome:"
const campaignKey = ({ id, nome }: IMarketingReference) => id ?? `${BY_NAME}${nome}`
const campaignCondition = (key: string) => (key.startsWith(BY_NAME) ? { "campanha.id": null, "campanha.nome": key.slice(BY_NAME.length) } : { "campanha.id": key })

/** Classes que não têm interação registrada: só a aquisição do resumo as guarda. */
const SUMMARY_ONLY: readonly OriginClass[] = ["desconhecida", "restrita"]

/**
 * Condição dos filtros publicitários para a consulta de leads; origem, campanha e tipo valem para a MESMA interação.
 * `null` = nada a filtrar; filtrar sem `marketing.view` é recusado (403).
 */
export async function marketingLeadCondition(ctx: CompanyContext, filter: MarketingLeadFilter, now = new Date()): Promise<Record<string, unknown> | null> {
    const { origemMarketing, campanhaMarketing, formularioMarketing, tipoInteracao } = filter
    if (!origemMarketing && !campanhaMarketing && !formularioMarketing && !tipoInteracao) return null
    assertMarketing(ctx, "marketing.view")
    const policy = await getRetentionPolicy()
    const company = new Types.ObjectId(ctx.companyId)
    const visible = visibleInteractions(policy, now)
    if (origemMarketing && SUMMARY_ONLY.includes(origemMarketing)) {
        if (campanhaMarketing || formularioMarketing || tipoInteracao === "posterior") return { _id: { $in: [] } }
        const known = await MarketingInteraction.distinct("leadId", { companyId: company, natureza: "aquisicao", $and: visible })
        const restricted = await MarketingInteraction.distinct("leadId", { companyId: company, natureza: "aquisicao", $and: restrictedInteractions(policy, now) })
        if (origemMarketing === "restrita") return { $or: [{ "origemMarketing.aquisicao.classificacao": "restrita" }, { _id: { $in: restricted } }] }
        return { _id: { $nin: [...known, ...restricted] }, "origemMarketing.aquisicao.classificacao": { $ne: "restrita" } }
    }
    const leadIds = await MarketingInteraction.distinct("leadId", {
        companyId: company,
        ...(origemMarketing ? { classificacao: origemMarketing } : {}),
        ...(campanhaMarketing ? campaignCondition(campanhaMarketing) : {}),
        ...(formularioMarketing ? { "formulario.id": formularioMarketing } : {}),
        ...(tipoInteracao ? { natureza: tipoInteracao } : {}),
        $and: visible,
    })
    return { _id: { $in: leadIds } }
}

/** Ainda dentro do prazo da jornada, mas sem autorização válida: aparece como restrita. */
function restrictedInteractions(policy: RetentionPolicy, now: Date): Record<string, unknown>[] {
    return [...activeConditions(policy, "retencaoJornada", JOURNEY_PATHS, now), { $nor: [{ $and: [{ bloqueadaEm: null }, ...activeConditions(policy, "validadeAutorizacao", AUTHORIZATION_PATHS, now)] }] }]
}

async function listReferences(ctx: CompanyContext, field: "campanha" | "formulario", semNome: string, now: Date): Promise<OriginReferenceDto[]> {
    assertMarketing(ctx, "marketing.view")
    await dbConnect()
    const policy = await getRetentionPolicy()
    const text = { $type: "string" } as const
    const informed = field === "campanha" ? { $or: [{ "campanha.id": text }, { "campanha.nome": text }] } : { "formulario.id": text }
    const docs = (await MarketingInteraction.find({ companyId: new Types.ObjectId(ctx.companyId), ...informed, $and: visibleInteractions(policy, now) })
        .select(`leadId ${field}`)
        .lean()) as Array<Pick<IMarketingInteraction, "leadId" | "campanha" | "formulario">>
    if (docs.length === 0) return []
    const reachable = new Set((await Lead.distinct("_id", { $and: [await leadScopeFilter(ctx), { _id: { $in: docs.map((doc) => doc.leadId) } }] })).map(String))
    const names = new Map<string, string>()
    for (const doc of docs) {
        const reference = doc[field]
        if (!reference || !reachable.has(String(doc.leadId))) continue
        const key = field === "campanha" ? campaignKey(reference) : reference.id!
        names.set(key, reference.nome || names.get(key) || semNome)
    }
    return [...names].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

/** Campanhas publicitárias dos leads que a pessoa alcança. */
export const listMarketingCampaigns = (ctx: CompanyContext, now = new Date()) => listReferences(ctx, "campanha", "Campanha sem nome", now)

/** Formulários da Meta que trouxeram leads que a pessoa alcança (ZC-96). */
export const listMarketingForms = (ctx: CompanyContext, now = new Date()) => listReferences(ctx, "formulario", "Formulário sem nome", now)
