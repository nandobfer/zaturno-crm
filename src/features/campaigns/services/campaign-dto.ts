import { Types } from "mongoose"
import { Offer } from "@/lib/db/models/Offer"
import { User } from "@/lib/db/models/User"
import type { ICampaign } from "@/lib/db/models/Campaign"
import { offerSituation, type OfferSituation } from "@/features/offers/constants"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { unclosedQuoteFilterSchema } from "@/features/unclosed-quotes/schemas"
import type { CampaignApprovalAction, CampaignOfferMode } from "../constants"
import { campaignTemplateSchema, purchaseRuleSchema, segmentFiltersSchema, type CampaignData, type CampaignInput, type SegmentInput } from "../schemas"
import type { CampaignListItemDto, DispatchProgressDto } from "../types"
import { campaignSituation } from "../utils/campaign-situation"
import { currentApproval, type NamedApprovalStep } from "../utils/campaign-history"
import { buildSchedulePlan } from "../utils/schedule-plan"
import { campaignReservationHours } from "../utils/reservation"
import { toDispatchDto } from "./dispatch-dto"

/** Leitura da campanha gravada → formatos do schema e dos DTOs (campanhas antigas têm campos ausentes). */

/** Filtros do Classificador gravados → schema (vazios somem). */
function classificadorFiltersOf(stored: ICampaign["segmento"]["filtros"]["classificador"]): SegmentInput["filtros"]["classificador"] {
    if (!stored) return undefined
    const value = {
        ...(stored.classes?.length ? { classes: stored.classes.map(String) } : {}),
        ...(stored.recompra?.length ? { recompra: stored.recompra as NonNullable<NonNullable<SegmentInput["filtros"]["classificador"]>["recompra"]> } : {}),
        ...(stored.indicados?.motivos?.length ? { indicados: { motivos: stored.indicados.motivos as NonNullable<NonNullable<NonNullable<SegmentInput["filtros"]["classificador"]>["indicados"]>["motivos"]> } } : {}),
    }
    return Object.keys(value).length ? value : undefined
}

/** Segmento gravado → formato do schema (ids como string). */
export function segmentOf(campaign: Pick<ICampaign, "segmento">): SegmentInput {
    const filtros = campaign.segmento?.filtros ?? {}
    const lista = campaign.segmento?.lista
    return {
        filiais: campaign.segmento?.filiais === "todas" ? "todas" : (campaign.segmento?.filiais ?? []).map(String),
        filtros: {
            cidades: filtros.cidades,
            ufs: filtros.ufs,
            etapas: filtros.etapas as SegmentInput["filtros"]["etapas"],
            interesseMin: filtros.interesseMin,
            campanhasAnteriores: filtros.campanhasAnteriores?.map(String),
            situacaoCompra: filtros.situacaoCompra?.length ? (filtros.situacaoCompra as SegmentInput["filtros"]["situacaoCompra"]) : undefined,
            frequencia: filtros.frequencia?.faixas?.length ? (filtros.frequencia as SegmentInput["filtros"]["frequencia"]) : undefined,
            compraProdutos: purchaseRulesOf(filtros.compraProdutos),
            classificador: classificadorFiltersOf(filtros.classificador),
            produtosComprados: filtros.produtosComprados?.productIds?.length ? { productIds: filtros.produtosComprados.productIds.map(String), meses: filtros.produtosComprados.meses } : undefined,
            periodoCompra: filtros.periodoCompra?.de ? (filtros.periodoCompra as SegmentInput["filtros"]["periodoCompra"]) : undefined,
            faturamento12m: filtros.faturamento12m ? { de: filtros.faturamento12m.de ?? null, ate: filtros.faturamento12m.ate ?? null } : undefined,
            carteira: filtros.carteira ? { vendedores: (filtros.carteira.vendedores ?? []).map(String), incluirBolsao: filtros.carteira.incluirBolsao !== false } : undefined,
            cotacaoNaoFechada: unclosedFilterOf(filtros.cotacaoNaoFechada),
            camposCliente: clientFieldsOf(filtros.camposCliente),
        },
        lista: lista?.clientIds?.length ? { clientIds: lista.clientIds.map(String), arquivo: lista.arquivo, importadaEm: lista.importadaEm ? new Date(lista.importadaEm).toISOString() : undefined } : null,
        ...(campaign.segmento?.excluidos?.length ? { excluidos: campaign.segmento.excluidos.map(String) } : {}),
        publicoPronto: campaign.segmento?.publicoPronto ?? null,
    }
}

/** Campos do cliente gravados → schema (inválido some; nenhum = sem filtro). */
function clientFieldsOf(raw: unknown): SegmentInput["filtros"]["camposCliente"] {
    if (!Array.isArray(raw) || !raw.length) return undefined
    const parsed = segmentFiltersSchema.shape.camposCliente.safeParse(raw)
    return parsed.success && parsed.data?.length ? parsed.data : undefined
}

/** Cotação não fechada gravada → schema (inválida some; o objeto vazio é o filtro ligado sem recortes). */
function unclosedFilterOf(raw: unknown): SegmentInput["filtros"]["cotacaoNaoFechada"] {
    if (!raw) return undefined
    const parsed = unclosedQuoteFilterSchema.safeParse(raw)
    return parsed.success ? parsed.data : undefined
}

/** Regras de compra gravadas → schema (regra inválida é descartada; nenhuma = sem filtro). */
function purchaseRulesOf(raw: unknown): SegmentInput["filtros"]["compraProdutos"] {
    if (!Array.isArray(raw)) return undefined
    const rules = raw.flatMap((rule) => {
        const parsed = purchaseRuleSchema.safeParse(rule)
        return parsed.success ? [parsed.data] : []
    })
    return rules.length ? rules : undefined
}

/** Template gravado → schema; formato anterior à escolha do template (sem `templateId`) vira "sem template". */
export function templateOf(campaign: Pick<ICampaign, "template">): CampaignData["template"] {
    const parsed = campaignTemplateSchema.safeParse(campaign.template)
    return parsed.success ? parsed.data : null
}

/** O que a campanha divulga; campanha antiga (sem `oferta.modo`) é "oferta" com `offerId` e "nenhuma" sem. */
export function offerModeOf(campaign: Pick<ICampaign, "oferta" | "offerId">): CampaignOfferMode {
    return campaign.oferta?.modo ?? (campaign.offerId ? "oferta" : "nenhuma")
}

export function inputOf(campaign: ICampaign): CampaignInput {
    return {
        nome: campaign.nome,
        objetivo: campaign.objetivo ?? "",
        regras: campaign.regras ?? "",
        metas: (campaign.metas ?? []).map((meta) => ({ goalTypeId: String(meta.goalTypeId), valor: meta.valor })),
        segmento: segmentOf(campaign),
        oferta: { modo: offerModeOf(campaign), productIds: (campaign.oferta?.productIds ?? []).map(String) },
        offerId: campaign.offerId ? String(campaign.offerId) : null,
        whatsappNumberId: campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null,
        template: templateOf(campaign),
        periodo: { inicio: campaign.periodo?.inicio ?? null, fim: campaign.periodo?.fim ?? null },
        agenda: { inicio: campaign.agenda?.inicio ?? null, janela: campaign.agenda.janela, porMinuto: campaign.agenda.porMinuto },
        alocacao: { modo: campaign.alocacao?.modo ?? "filial", vendedores: (campaign.alocacao?.vendedores ?? []).map(String), reservaHoras: campaignReservationHours(campaign) },
    }
}

/** Limite de 24 h do número de envio; `undefined` = indisponível (plano e término ficam vazios). */
export type ChannelLimit = number | null | undefined

export function plan(campaign: Pick<ICampaign, "agenda" | "publicoEstimado">, limiteDiario: ChannelLimit) {
    if (!campaign.agenda?.inicio || limiteDiario === undefined) return null
    return buildSchedulePlan({ inicio: new Date(campaign.agenda.inicio), janela: campaign.agenda.janela, porMinuto: campaign.agenda.porMinuto, total: campaign.publicoEstimado?.contatos ?? 0, limiteDiario })
}

export async function offerMap(companyId: string, ids: Array<Types.ObjectId | null>) {
    const valid = ids.filter((id): id is Types.ObjectId => Boolean(id))
    const offers = valid.length ? await Offer.find({ companyId, _id: { $in: valid } }).select("_id nome ativa vigencia").lean() : []
    return new Map(offers.map((offer) => [String(offer._id), { nome: offer.nome, situacao: offerSituation({ ativa: offer.ativa !== false, vigencia: offer.vigencia }) }]))
}

/** Alteração aguardando aprovação (#293): quem enviou e quando. */
export function pendingChangeOf(campaign: Pick<ICampaign, "alteracaoPendente">, people: CampaignPeople): CampaignListItemDto["alteracaoPendente"] {
    const pending = campaign.alteracaoPendente
    if (!pending) return null
    const id = String(pending.enviadaPor)
    return { enviadaPor: { id, nome: people.byUserId.get(id) ?? "Usuário" }, enviadaEm: new Date(pending.enviadaEm).toISOString() }
}

/** Nomes das pessoas das campanhas: quem criou (id da conta, `authId`, do `createdBy`) e quem agiu na aprovação. */
export interface CampaignPeople {
    byUserId: Map<string, string>
    byAuthId: Map<string, { id: string; nome: string }>
}

export async function campaignPeople(campaigns: ReadonlyArray<Pick<ICampaign, "aprovacao" | "createdBy" | "alteracaoPendente">>): Promise<CampaignPeople> {
    const authIds = [...new Set(campaigns.map((campaign) => campaign.createdBy).filter((id): id is string => Boolean(id) && id !== "system"))]
    const [byUserId, creators] = await Promise.all([
        userDisplayNames(campaigns.flatMap((campaign) => [...(campaign.aprovacao ?? []).map((item) => item.userId), campaign.alteracaoPendente?.enviadaPor ?? null])),
        authIds.length ? User.find({ authId: { $in: authIds } }).select("_id authId nome").lean() : [],
    ])
    return { byUserId, byAuthId: new Map(creators.map((user) => [user.authId, { id: String(user._id), nome: user.nome }])) }
}

export function namedSteps(campaign: Pick<ICampaign, "aprovacao">, people: CampaignPeople): NamedApprovalStep[] {
    return (campaign.aprovacao ?? []).map((item) => ({
        acao: item.acao as CampaignApprovalAction,
        userNome: item.userId ? (people.byUserId.get(String(item.userId)) ?? "Usuário") : "Sistema",
        observacao: item.observacao ?? null,
        em: new Date(item.em).toISOString(),
        ...(item.diff?.length ? { diff: item.diff } : {}),
    }))
}

export function creatorOf(campaign: Pick<ICampaign, "createdBy">, people: CampaignPeople): CampaignListItemDto["criadaPor"] {
    if (!campaign.createdBy) return null
    const user = people.byAuthId.get(campaign.createdBy)
    return user ? { id: user.id, nome: user.nome } : null
}

export function toListItem(
    campaign: ICampaign,
    offers: Map<string, { nome: string; situacao: OfferSituation }>,
    limiteDiario: ChannelLimit,
    leads: Map<string, number>,
    people: CampaignPeople,
    progress: Map<string, DispatchProgressDto> = new Map(),
): CampaignListItemDto {
    const modo = offerModeOf(campaign)
    const offer = modo === "oferta" && campaign.offerId ? offers.get(String(campaign.offerId)) : undefined
    return {
        id: String(campaign._id),
        codigo: campaign.codigo,
        nome: campaign.nome,
        objetivo: campaign.objetivo ?? "",
        status: campaignSituation(campaign.status, campaign.periodo?.fim),
        oferta: campaign.offerId && offer ? { id: String(campaign.offerId), ...offer } : null,
        ofertaModo: modo,
        produtosAvulsos: modo === "produtos" ? (campaign.oferta?.productIds ?? []).length : 0,
        periodo: { inicio: campaign.periodo?.inicio ?? null, fim: campaign.periodo?.fim ?? null },
        publicoEstimado: { contatos: campaign.publicoEstimado?.contatos ?? 0, clientes: campaign.publicoEstimado?.clientes ?? 0 },
        agendaInicio: campaign.agenda?.inicio ? new Date(campaign.agenda.inicio).toISOString() : null,
        // Previsão pelo plano de envio (ritmo, janela e limite de 24 h).
        terminoPrevisto: plan(campaign, limiteDiario)?.terminoPrevisto ?? null,
        disparo: toDispatchDto(campaign, leads.get(String(campaign._id)) ?? 0, progress.get(String(campaign._id)) ?? null),
        submetidaPor: campaign.submetidaPor ? String(campaign.submetidaPor) : null,
        criadaEm: campaign.createdAt ? new Date(campaign.createdAt).toISOString() : new Date().toISOString(),
        criadaPor: creatorOf(campaign, people),
        aprovacaoResumo: currentApproval(namedSteps(campaign, people)),
        alteracaoPendente: pendingChangeOf(campaign, people),
    }
}
