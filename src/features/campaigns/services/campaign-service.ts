import { assertCampaignFitsPlan } from "../dispatch/plan-quota"
import { assertSpendAllows } from "@/features/whatsapp/costs/spend-guard"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Campaign, type ICampaign, type ICampaignGoal } from "@/lib/db/models/Campaign"
import { CampaignRecipient } from "@/lib/db/models/CampaignRecipient"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { resolvePrice } from "@/features/products/pricing"
import { isSellablePrice } from "@/features/products/price-rules"
import { endsOnOrAfter, OFFER_WITHOUT_PRICE_MESSAGE } from "@/features/offers/constants"
import { offerHasSellableItem } from "./campaign-offer-price"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { goalTypesByIds } from "@/features/goal-types/services/goal-type-service"
import { assertStage, getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { normalizeSegmentClientFields, withValidClientFields } from "./segment-client-fields"
import { OPT_OUT_STAGE } from "@/features/funnel/board"
import type { CampaignStatusFilter } from "../constants"
import { isReservationHours, type CampaignData, type CampaignProductsInput } from "../schemas"
import { assertSalesAgentAvailable } from "@/features/sales-agent/services/availability"
import type { CampaignDetailDto, CampaignListItemDto } from "../types"
import { campaignEditMode, checkCampaignAction, editBlockedReason, isDispatchAction, type CampaignAction, type EditModeInput } from "../utils/lifecycle"
import { campaignSituation, periodIssues, situationFilter } from "../utils/campaign-situation"
import { campaignSearchFilter } from "../utils/campaign-search"
import { buildCampaignHistory } from "../utils/campaign-history"
import { leadsByCampaign, progressByCampaign } from "./dispatch-dto"
import { pendingChangeDetail } from "./campaign-change-dto"
import { discardEndedChanges, discardPendingChange, discardReasonOf } from "./campaign-change-discard"
import { renderCommon, renderWithSources, type CampaignTemplateValue } from "../utils/template-variables"
import { dispatchExpiredReason } from "../utils/campaign-situation"
import { offerSituation } from "@/features/offers/constants"
import { Client } from "@/lib/db/models/Client"
import { runDispatchAction } from "../dispatch/actions"
import { loadFixedData } from "./dispatch-data"
import { toStoredPlan } from "./campaign-goal-timing"
import { audienceScope, computeAudience, type AudienceScope } from "./audience-service"
import { assertCampaignTemplate } from "./campaign-template-service"
import { getChannelLimit } from "./channel-limit-service"
import { requireCompanyNumber, WHATSAPP_NUMBER_REQUIRED } from "@/features/whatsapp/numbers/credentials"
import { CAMPAIGN_REQUIRES_META_MESSAGE, CAMPAIGN_REQUIRES_META_NUMBER, WHATSAPP_NOT_CONFIGURED, WHATSAPP_NUMBER_INACTIVE } from "@/features/whatsapp/constants"
import { channelOfNumber } from "@/features/whatsapp/numbers/directory"
import { campaignPeople, creatorOf, inputOf, namedSteps, offerMap, offerModeOf, plan, segmentOf, templateOf, toListItem, type ChannelLimit } from "./campaign-dto"

/**
 * Campanhas: CRUD de rascunho/agendada, prévia de público e plano, ciclo de aprovação com
 * auditoria e tempo real. Aprovar congela o público e deixa a campanha Agendada para o motor de
 * disparo (`dispatch/engine.ts`, canal WhatsApp do CRM); iniciar, pausar, retomar, concluir e abortar
 * mudam o status que o motor obedece (`dispatch/actions.ts`).
 */

/** Aprovada (público congelado): o progresso do disparo é contado nos destinatários. */
const isDispatched = (campaign: Pick<ICampaign, "status">) => campaign.status !== "rascunho" && campaign.status !== "aguardando_aprovacao"

const notFound = () => new DomainError(404, "Campanha não encontrada")

/** Quem edita e como (#293): situação exibida, quem submeteu e se há alteração pendente. */
export function editModeInput(ctx: CompanyContext, campaign: Pick<ICampaign, "status" | "periodo" | "submetidaPor" | "alteracaoPendente">): EditModeInput {
    return {
        status: campaignSituation(campaign.status, campaign.periodo?.fim),
        userId: ctx.auth.userId,
        submetidaPor: campaign.submetidaPor ? String(campaign.submetidaPor) : null,
        alteracaoPendente: Boolean(campaign.alteracaoPendente),
    }
}

export async function campaignScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    // Campanhas são da empresa; quem tem filial restrita vê as que criou ou cujo segmento inclui suas filiais.
    const scope = await ctx.scope("campaigns.view")
    if (!scope.allowed) return { companyId: ctx.companyId, _id: { $in: [] } }
    const dim = scope.dimensions.filial
    if (!dim || dim.kind === "global") return { companyId: ctx.companyId }
    const ids = dim.values.filter((value): value is string => typeof value === "string").map((id) => new Types.ObjectId(id))
    return { companyId: ctx.companyId, $or: [{ "segmento.filiais": "todas" }, { "segmento.filiais": { $in: ids } }, { createdBy: ctx.auth.authId }] }
}

export async function findCampaign(ctx: CompanyContext, id: string): Promise<ICampaign> {
    if (!Types.ObjectId.isValid(id)) throw notFound()
    await dbConnect()
    const campaign = (await Campaign.findOne({ ...(await campaignScopeFilter(ctx)), _id: id }).lean()) as ICampaign | null
    if (!campaign) throw notFound()
    return campaign
}

/** Número de envio da campanha (ZC-37); `null` = rascunho sem número (vale o único ativo da empresa). */
export const campaignNumberId = (campaign: Pick<ICampaign, "whatsappNumberId">): string | null => (campaign.whatsappNumberId ? String(campaign.whatsappNumberId) : null)

/**
 * Limite de 24 h de cada número de envio das campanhas com data de início (uma leitura por número); falha não
 * quebra a leitura. Chave `""` = campanhas sem número.
 */
async function channelLimitsFor(ctx: CompanyContext, campaigns: ReadonlyArray<Pick<ICampaign, "agenda" | "whatsappNumberId">>): Promise<Map<string, ChannelLimit>> {
    const numbers = [...new Set(campaigns.filter((campaign) => campaign.agenda?.inicio).map((campaign) => campaignNumberId(campaign) ?? ""))]
    const limits = new Map<string, ChannelLimit>()
    await Promise.all(
        numbers.map(async (numberId) => {
            try {
                limits.set(numberId, (await getChannelLimit(ctx, numberId || null)).limite)
            } catch {
                limits.set(numberId, undefined)
            }
        }),
    )
    return limits
}

const limitOf = (limits: Map<string, ChannelLimit>, campaign: Pick<ICampaign, "whatsappNumberId">): ChannelLimit => limits.get(campaignNumberId(campaign) ?? "")

export async function listCampaigns(ctx: CompanyContext, query: { status?: CampaignStatusFilter[]; de?: Date; ate?: Date; busca?: string }): Promise<CampaignListItemDto[]> {
    await dbConnect()
    const and: Record<string, unknown>[] = [await campaignScopeFilter(ctx)]
    // "Ativa" e "Encerrada" dependem da data fim do período (situação exibida, nunca gravada).
    if (query.status?.length) and.push(situationFilter(query.status))
    if (query.de || query.ate) and.push({ createdAt: { ...(query.de ? { $gte: query.de } : {}), ...(query.ate ? { $lte: query.ate } : {}) } })
    const search = campaignSearchFilter(query.busca)
    if (search) and.push(search)
    const campaigns = (await Campaign.find({ $and: and }).sort({ createdAt: -1 }).limit(300).lean()) as ICampaign[]
    // Alteração pendente de campanha que terminou é descartada na leitura (#293, sem agendador).
    for (const campaign of campaigns) {
        const reason = discardReasonOf(campaign)
        if (reason && (await discardPendingChange(ctx.companyId, campaign, reason))) campaign.alteracaoPendente = null
    }
    const [offers, limits, leads, people, progress] = await Promise.all([
        offerMap(ctx.companyId, campaigns.map((c) => c.offerId)),
        channelLimitsFor(ctx, campaigns),
        leadsByCampaign(ctx.companyId, campaigns.map((c) => c._id)),
        campaignPeople(campaigns),
        progressByCampaign(ctx.companyId, campaigns.filter(isDispatched).map((c) => c._id)),
    ])
    return campaigns.map((campaign) => toListItem(campaign, offers, limitOf(limits, campaign), leads, people, progress))
}

export async function getCampaign(ctx: CompanyContext, id: string): Promise<CampaignDetailDto> {
    let campaign = await findCampaign(ctx, id)
    if (await discardEndedChanges(ctx.companyId, [campaign])) campaign = await findCampaign(ctx, id)
    const [offers, people, limits, leads, progress] = await Promise.all([
        offerMap(ctx.companyId, [campaign.offerId]),
        campaignPeople([campaign]),
        channelLimitsFor(ctx, [campaign]),
        leadsByCampaign(ctx.companyId, [campaign._id]),
        progressByCampaign(ctx.companyId, isDispatched(campaign) ? [campaign._id] : []),
    ])
    const limite = limitOf(limits, campaign)
    const steps = namedSteps(campaign, people)
    const criadaEm = campaign.createdAt ? new Date(campaign.createdAt).toISOString() : new Date().toISOString()
    const exclusoes = campaign.publicoEstimado?.exclusoes
    return {
        ...toListItem(campaign, offers, limite, leads, people, progress),
        input: inputOf(campaign),
        exclusoes: {
            foraFiliais: exclusoes?.foraFiliais ?? 0,
            foraLista: exclusoes?.foraLista ?? 0,
            foraFiltros: exclusoes?.foraFiltros ?? 0,
            semWhatsapp: exclusoes?.semWhatsapp ?? 0,
            tiradosMao: exclusoes?.tiradosMao ?? 0,
            optOut: exclusoes?.optOut ?? 0,
        },
        plano: plan(campaign, limite),
        templateEnviado: campaign.disparo?.templateEnviado ?? null,
        // Variáveis do destinatário aparecem como a origem entre colchetes ("[Razão social]").
        textoEnviado: campaign.disparo?.textoEnviado ? renderWithSources(campaign.disparo.textoEnviado, "body", templateOf(campaign) ?? { templateId: "", nome: "", idioma: "", categoria: "MARKETING" }, null, null) : null,
        aprovacao: steps.map(({ acao, userNome, observacao, em }) => ({ acao, userNome, observacao, em })),
        historico: buildCampaignHistory({ em: criadaEm, nome: creatorOf(campaign, people)?.nome ?? null }, steps),
        regras: campaign.regras ?? "",
        statusGravado: campaign.status,
        podeEditar: campaignEditMode(editModeInput(ctx, campaign)) === "completo",
        modoEdicao: campaignEditMode(editModeInput(ctx, campaign)),
        motivoBloqueioEdicao: editBlockedReason(editModeInput(ctx, campaign)),
        versao: campaign.updatedAt ? new Date(campaign.updatedAt).toISOString() : null,
        alteracao: await pendingChangeDetail(ctx.companyId, campaign, people),
    }
}

/**
 * Metas escolhidas → cópia do tipo (nome, tipo do valor, métrica). Tipo de outra empresa é recusado;
 * o realizado já informado numa meta personalizada é mantido.
 */
export async function goalsDocument(ctx: CompanyContext, metas: CampaignData["metas"], current: ICampaignGoal[] = []): Promise<ICampaignGoal[]> {
    const types = await goalTypesByIds(ctx.companyId, metas.map((meta) => meta.goalTypeId))
    const previous = new Map(current.map((meta) => [String(meta.goalTypeId), meta]))
    return metas.map((meta) => {
        const type = types.get(meta.goalTypeId)
        if (!type) throw new DomainError(422, "Tipo de meta não encontrado: atualize a lista de metas.", "GOAL_TYPE_NOT_FOUND")
        if (type.tipoValor === "percentual" && meta.valor > 100) throw new DomainError(422, `${type.nome}: o percentual vai até 100%.`, "GOAL_VALUE_INVALID")
        const kept = previous.get(meta.goalTypeId)
        return {
            goalTypeId: type._id,
            nome: type.nome,
            tipoValor: type.tipoValor,
            metrica: type.metrica ?? null,
            valor: meta.valor,
            realizado: kept?.realizado ?? null,
            realizadoEm: kept?.realizadoEm ?? null,
            realizadoPor: kept?.realizadoPor ?? null,
        }
    })
}

/** Produtos avulsos: só os ativos da empresa com preço (R$ 0,00 = grátis vale, ZC-35; os sem preço são descartados em silêncio, #54). */
async function activeProductIds(companyId: string, ids: readonly string[]): Promise<Types.ObjectId[]> {
    if (!ids.length) return []
    const found = (await Product.find({ companyId, _id: { $in: ids.map((id) => new Types.ObjectId(id)) }, ativo: true })
        .select("_id precos")
        .lean()) as Array<Pick<IProduct, "_id" | "precos">>
    const valid = new Set(found.filter((product) => isSellablePrice(resolvePrice(product.precos))).map((product) => String(product._id)))
    return ids.filter((id) => valid.has(id)).map((id) => new Types.ObjectId(id))
}

export async function toDocument(ctx: CompanyContext, input: Partial<CampaignData>, current?: ICampaign): Promise<Record<string, unknown>> {
    const doc: Record<string, unknown> = { ...input }
    if (input.segmento) {
        // Etapas do segmento: colunas do funil da empresa (ZC-29); chave inexistente → 400 `COLUMN_NOT_FOUND`.
        // Opt-out não entra: esses clientes são excluídos do público de qualquer forma.
        if (input.segmento.filtros.etapas?.length) {
            const board = await getFunnelBoard(ctx.companyId)
            for (const key of input.segmento.filtros.etapas) {
                assertStage(board, key)
                if (key === OPT_OUT_STAGE) throw new DomainError(400, `Opt-out não é uma etapa de público: esses clientes ficam fora de qualquer campanha.`, "INVALID_SEGMENT_STAGE")
            }
        }
        // Campos do cliente (ZC-87): campo de lista da empresa sem permissão própria; opção fora da lista → 422.
        const camposCliente = await normalizeSegmentClientFields(ctx.companyId, input.segmento.filtros.camposCliente)
        const lista = input.segmento.lista
        doc.segmento = {
            filiais: input.segmento.filiais === "todas" ? "todas" : input.segmento.filiais.map((id) => new Types.ObjectId(id)),
            filtros: { ...input.segmento.filtros, camposCliente },
            lista: lista?.clientIds.length ? { clientIds: lista.clientIds.map((id) => new Types.ObjectId(id)), arquivo: lista.arquivo, importadaEm: lista.importadaEm ? new Date(lista.importadaEm) : new Date() } : null,
            excluidos: [...new Set(input.segmento.excluidos ?? [])].map((id) => new Types.ObjectId(id)),
            publicoPronto: input.segmento.publicoPronto ?? null,
        }
    }
    if (input.alocacao) doc.alocacao = await allocationDocument(ctx, input.alocacao, current)
    if (input.metas) doc.metas = await goalsDocument(ctx, input.metas, current?.metas)
    // Número de envio (ZC-37): só número ativo da empresa (de outra empresa = 404; desativado = 409).
    if (input.whatsappNumberId !== undefined) {
        doc.whatsappNumberId = input.whatsappNumberId ? new Types.ObjectId(await assertCampaignNumber(ctx, { whatsappNumberId: new Types.ObjectId(input.whatsappNumberId) })) : null
    }
    if (input.oferta) {
        const modo = input.oferta.modo
        doc.oferta = { modo, productIds: modo === "produtos" ? await activeProductIds(ctx.companyId, input.oferta.productIds) : [] }
        // Só o modo "oferta" vincula uma oferta cadastrada (dados da oferta no template, trava da oferta).
        if (modo !== "oferta") doc.offerId = null
    }
    return doc
}

/**
 * Responsáveis pelas respostas. Escolher `agente` (ZC-90) exige o Agente Atendente disponível (422
 * `SALES_AGENT_UNAVAILABLE`); campanha que já estava no modo não é travada aqui (submeter e aprovar conferem de novo, e o
 * disparo em andamento cai na regra da carteira). Sem vendedores; a reserva não se aplica e o tempo gravado fica como
 * estava (ou o enviado, se válido).
 */
async function allocationDocument(ctx: CompanyContext, alocacao: CampaignData["alocacao"], current?: ICampaign): Promise<ICampaign["alocacao"]> {
    if (alocacao.modo !== "agente") return { modo: alocacao.modo, vendedores: alocacao.vendedores.map((id) => new Types.ObjectId(id)), reservaHoras: alocacao.reservaHoras }
    if (current?.alocacao?.modo !== "agente") await assertSalesAgentAvailable(ctx.companyId)
    return { modo: "agente", vendedores: [], reservaHoras: isReservationHours(alocacao.reservaHoras) ? alocacao.reservaHoras : (current?.alocacao?.reservaHoras ?? null) }
}

async function nextCode(companyId: string): Promise<string> {
    const last = await Campaign.findOne({ companyId }).sort({ codigo: -1 }).select("codigo").lean()
    const number = last ? Number(last.codigo.replace(/\D/g, "")) + 1 : 1
    return `CMP-${String(number).padStart(4, "0")}`
}

async function refreshAudience(ctx: CompanyContext, segment: CampaignData["segmento"], products?: CampaignProductsInput | null, escopo?: AudienceScope) {
    const result = await computeAudience(ctx, segment, products, escopo)
    return { contatos: result.contatos, clientes: result.clientes, exclusoes: result.exclusoes }
}

/** Oferta/produtos da campanha gravada (base dos indicados do Classificador). */
function productsOf(campaign: Pick<ICampaign, "oferta" | "offerId">): CampaignProductsInput {
    return { modo: offerModeOf(campaign), offerId: campaign.offerId ? String(campaign.offerId) : null, productIds: (campaign.oferta?.productIds ?? []).map(String) }
}

/** Oferta/produtos do formulário (com o que já está gravado no que não veio). */
function productsOfInput(input: Partial<CampaignData>, current?: ICampaign): CampaignProductsInput | null {
    const oferta = input.oferta ?? (current ? { modo: offerModeOf(current), productIds: (current.oferta?.productIds ?? []).map(String) } : null)
    if (!oferta) return null
    const offerId = input.offerId !== undefined ? input.offerId : current?.offerId ? String(current.offerId) : null
    return { modo: oferta.modo, offerId, productIds: oferta.productIds ?? [] }
}

export async function publish(ctx: CompanyContext, campaign: Pick<ICampaign, "_id" | "status">) {
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: null, event: "campaign-updated", payload: { campaignId: String(campaign._id), status: campaign.status } })
}

export async function createCampaign(ctx: CompanyContext, received: CampaignData): Promise<CampaignDetailDto> {
    await dbConnect()
    // Campos do cliente validados e na grafia gravada antes da estimativa: o público estimado usa os mesmos valores gravados.
    const input = { ...received, segmento: await withValidClientFields(ctx.companyId, received.segmento) }
    const publicoEstimado = await refreshAudience(ctx, input.segmento, productsOfInput(input))
    const document = await toDocument(ctx, input)
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const campaign = new Campaign({ ...document, companyId: ctx.companyId, codigo: await nextCode(ctx.companyId), status: "rascunho", publicoEstimado })
        campaign.set("_auditContext", createAuditContext(ctx.auth.authId))
        try {
            await campaign.save()
        } catch (error) {
            if ((error as { code?: number }).code === 11000) continue
            throw error
        }
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Campanha", entidadeId: String(campaign._id), acao: "CRIAR", depois: { codigo: campaign.codigo, nome: campaign.nome, ...(input.segmento.lista ? { listaImportada: input.segmento.lista.clientIds.length } : {}), ...(input.segmento.excluidos?.length ? { tiradosMao: input.segmento.excluidos.length } : {}) } })
        await publish(ctx, campaign)
        return getCampaign(ctx, String(campaign._id))
    }
    throw new DomainError(409, "Não foi possível gerar o código da campanha. Tente novamente.", "CODE_CONFLICT")
}

export async function updateCampaign(ctx: CompanyContext, id: string, received: Partial<CampaignData>): Promise<CampaignDetailDto> {
    const current = await findCampaign(ctx, id)
    const input = received.segmento ? { ...received, segmento: await withValidClientFields(ctx.companyId, received.segmento) } : received
    const mode = campaignEditMode(editModeInput(ctx, current))
    if (mode !== "completo") {
        const message = mode === "alteracao" ? "Campanha em andamento: envie a alteração para aprovação." : (editBlockedReason(editModeInput(ctx, current)) ?? "Edição não permitida")
        throw new DomainError(409, message, "NOT_EDITABLE")
    }
    const awaiting = current.status === "aguardando_aprovacao"
    const $set: Record<string, unknown> = await toDocument(ctx, input, current)
    // O atalho "Produtos da campanha" do filtro de compra (issue #125) depende do que a campanha divulga:
    // trocar a oferta ou os produtos também recalcula o público.
    const segmento = input.segmento ?? segmentOf(current)
    const offerChanged = input.oferta !== undefined || input.offerId !== undefined
    if (input.segmento || (offerChanged && usesCampaignProducts(segmento))) $set.publicoEstimado = await refreshAudience(ctx, segmento, productsOfInput(input, current))
    // Em aprovação (#293): só quem submeteu salva, e a campanha não pode voltar a ter pendência ("Antes de submeter").
    if (awaiting) Object.assign($set, await awaitingApprovalChecks(ctx, { ...current, ...$set } as ICampaign))
    // Editar campanha já aprovada volta para Rascunho: o público congelado e a aprovação deixam de valer.
    if (current.status === "agendada") {
        $set.status = "rascunho"
        await CampaignRecipient.deleteMany({ companyId: ctx.companyId, campaignId: current._id })
    }
    const history = awaiting ? { $push: { aprovacao: { acao: "alterar_em_aprovacao", userId: new Types.ObjectId(ctx.auth.userId), observacao: null, em: new Date() } } } : {}
    const updated = (await Campaign.findOneAndUpdate({ _id: current._id, companyId: ctx.companyId, status: current.status }, { $set, ...history, _auditContext: createAuditContext(ctx.auth.authId) }, { returnDocument: "after" }).lean()) as ICampaign | null
    if (!updated) throw new DomainError(409, "A campanha foi alterada por outra pessoa. Atualize e tente novamente.", "STALE_CAMPAIGN")
    const listaAntes = current.segmento?.lista?.clientIds?.length ?? 0
    const listaDepois = updated.segmento?.lista?.clientIds?.length ?? 0
    // Tirados à mão (#197): quem saiu e quem voltou ficam na auditoria.
    const tiradosAntes = (current.segmento?.excluidos ?? []).map(String)
    const tiradosDepois = (updated.segmento?.excluidos ?? []).map(String)
    const tirados = tiradosDepois.filter((clientId) => !tiradosAntes.includes(clientId))
    const devolvidos = tiradosAntes.filter((clientId) => !tiradosDepois.includes(clientId))
    const tiradosMudou = tirados.length > 0 || devolvidos.length > 0
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Campanha",
        entidadeId: id,
        acao: "ATUALIZAR",
        antes: { status: current.status, ...(listaAntes !== listaDepois ? { listaImportada: listaAntes } : {}), ...(tiradosMudou ? { tiradosMao: tiradosAntes.length } : {}) },
        depois: {
            status: updated.status,
            ...(awaiting ? { alteradaEmAprovacao: true } : {}),
            campos: Object.keys(input),
            ...(listaAntes !== listaDepois ? { listaImportada: listaDepois } : {}),
            ...(tiradosMudou ? { tiradosMao: tiradosDepois.length, clientesTirados: tirados, clientesDevolvidos: devolvidos } : {}),
        },
    })
    await publish(ctx, updated)
    return getCampaign(ctx, id)
}

/**
 * Salvar em Aguardando aprovação (#293): as mesmas checagens de submeter (pendências, público não vazio,
 * limite de 24 h do número disponível). O público é recalculado com o escopo de quem submeteu.
 */
async function awaitingApprovalChecks(ctx: CompanyContext, merged: ICampaign): Promise<Record<string, unknown>> {
    await assertSubmittable(ctx, merged)
    await getChannelLimit(ctx, await assertCampaignNumber(ctx, merged))
    const escopo = await audienceScope(ctx)
    const publico = await refreshAudience(ctx, segmentOf(merged), productsOf(merged), escopo)
    if (publico.contatos === 0) throw new DomainError(409, "O público está vazio: ajuste o segmento antes de salvar.", "EMPTY_AUDIENCE")
    return { publicoEstimado: publico, escopoPublico: escopo }
}

/**
 * Oferta do modo escolhido ainda vigente/agendada e com produto com preço, ou ao menos um produto avulso
 * ativo. "Sem oferta" não trava nada. Vale para submeter e para a alteração de campanha em andamento.
 */
export async function assertOfferAvailable(ctx: CompanyContext, campaign: Pick<ICampaign, "oferta" | "offerId" | "segmento">) {
    const modo = offerModeOf(campaign)
    if (modo === "oferta") {
        const offer = campaign.offerId
            ? ((await Offer.findOne({ _id: campaign.offerId, companyId: ctx.companyId, ativa: true, ...endsOnOrAfter(new Date()) })
                  .select("filiais vigencia itens")
                  .lean()) as Pick<IOffer, "filiais" | "vigencia" | "itens"> | null)
            : null
        if (!offer) throw new DomainError(409, "A oferta escolhida não está mais ativa: escolha outra oferta, produtos avulsos ou siga sem oferta.", "OFFER_UNAVAILABLE")
        if (!(await offerHasSellableItem(ctx.companyId, offer, segmentOf(campaign).filiais))) throw new DomainError(409, OFFER_WITHOUT_PRICE_MESSAGE, "OFFER_WITHOUT_PRICE")
    }
    if (modo === "produtos" && !(await activeProductIds(ctx.companyId, (campaign.oferta?.productIds ?? []).map(String))).length) {
        throw new DomainError(409, "Escolha ao menos um produto ativo ou siga sem oferta.", "NO_PRODUCTS")
    }
}

/**
 * O que trava submeter: período válido (início a partir de hoje, envios dentro dele), template e, no modo
 * escolhido, a oferta ainda vigente/agendada ou ao menos um produto ativo. "Sem oferta" não trava nada.
 */
async function assertSubmittable(ctx: CompanyContext, campaign: ICampaign) {
    await assertOfferAvailable(ctx, campaign)
    if (campaign.alocacao?.modo === "agente") await assertSalesAgentAvailable(ctx.companyId)
    if (!campaign.agenda?.inicio) throw new DomainError(409, "Defina a data de início dos envios na etapa Agenda.", "NO_START_DATE")
    const issues = periodIssues({ periodo: campaign.periodo, agendaInicio: campaign.agenda.inicio })
    if (issues.length) throw new DomainError(422, issues[0]!, "INVALID_PERIOD")
    await assertCampaignTemplate(ctx, templateOf(campaign), await assertCampaignNumber(ctx, campaign))
}

export const CAMPAIGN_NUMBER_INACTIVE_ERROR = "O número de envio da campanha está desativado."

/**
 * Número de envio da campanha (ZC-37) na submissão e na aprovação: ativo e da empresa. Rascunho sem número usa o
 * único ativo; com mais de um ativo, pede a escolha na etapa WhatsApp.
 */
export async function assertCampaignNumber(ctx: CompanyContext, campaign: Pick<ICampaign, "whatsappNumberId">): Promise<string> {
    // ZC-47: campanhas só pela Meta API — id de instância de WhatsApp Web (tela, API, MCP ou payload manipulado) → 422.
    if ((await channelOfNumber(String(ctx.companyId), campaignNumberId(campaign))) === "web") {
        throw new DomainError(422, CAMPAIGN_REQUIRES_META_MESSAGE, CAMPAIGN_REQUIRES_META_NUMBER)
    }
    try {
        return (await requireCompanyNumber(ctx.companyId, campaignNumberId(campaign))).id
    } catch (error) {
        if (!(error instanceof DomainError)) throw error
        if (error.code === WHATSAPP_NUMBER_INACTIVE) throw new DomainError(409, CAMPAIGN_NUMBER_INACTIVE_ERROR, WHATSAPP_NUMBER_INACTIVE)
        if (error.code === "NUMBER_NOT_FOUND") throw new DomainError(409, "O número de envio da campanha foi removido. Escolha outro na etapa WhatsApp.", WHATSAPP_NOT_CONFIGURED)
        if (error.code === WHATSAPP_NUMBER_REQUIRED) throw new DomainError(422, "Escolha o número de envio na etapa WhatsApp.", WHATSAPP_NUMBER_REQUIRED)
        throw error
    }
}

/** O segmento usa o atalho "Produtos da campanha" no filtro de compra. */
const usesCampaignProducts = (segmento: CampaignData["segmento"]) => (segmento.filtros.compraProdutos ?? []).some((rule) => "atalho" in rule.produtos)

async function assertDispatchInForce(ctx: CompanyContext, campaign: ICampaign) {
    const modo = offerModeOf(campaign)
    const offer =
        modo === "oferta" && campaign.offerId
            ? ((await Offer.findOne({ _id: campaign.offerId, companyId: ctx.companyId }).select("ativa vigencia").lean()) as Pick<IOffer, "ativa" | "vigencia"> | null)
            : null
    const reason = dispatchExpiredReason({
        periodo: campaign.periodo ?? null,
        ofertaModo: modo,
        oferta: offer ? { situacao: offerSituation({ ativa: offer.ativa !== false, vigencia: offer.vigencia }) } : null,
    })
    if (reason) throw new DomainError(409, reason, "CAMPAIGN_EXPIRED")
}

/**
 * Aprovar congela o público. Com o Classificador ligado, a classe (nome e cor do momento), a nota, o
 * motivo da indicação e a filial de cada destinatário ficam congelados junto (Resultado das indicações).
 */
async function freezeRecipients(ctx: CompanyContext, campaign: ICampaign): Promise<number> {
    // Escopo de quem submeteu (sem ele, o de quem aprova).
    const escopo = campaign.escopoPublico ? { filiais: campaign.escopoPublico.filiais ?? null, vendedores: campaign.escopoPublico.vendedores ?? null } : null
    const audience = await computeAudience(ctx, segmentOf(campaign), productsOf(campaign), escopo)
    const clientRows = (await Client.find({ companyId: ctx.companyId, _id: { $in: audience.incluidos.map((c) => new Types.ObjectId(c.id)) } }).select("_id vendedorId filialId").lean()) as Array<{
        _id: Types.ObjectId
        vendedorId?: Types.ObjectId | null
        filialId?: Types.ObjectId | null
    }>
    const sellers = new Map(clientRows.map((c) => [String(c._id), c.vendedorId ? String(c.vendedorId) : null]))
    const branches = new Map(clientRows.map((c) => [String(c._id), c.filialId ?? null]))
    const classes = new Map((audience.classificador?.classes ?? []).map((item) => [item.id, item]))
    const frozen = (client: (typeof audience.incluidos)[number]) => {
        if (!audience.classificador || !client.classificador) return null
        const klass = client.classificador.classeId ? classes.get(client.classificador.classeId) : undefined
        return {
            classeId: klass ? new Types.ObjectId(klass.id) : null,
            classeNome: klass?.nome ?? null,
            classeCor: klass?.cor ?? null,
            nota: client.classificador.nota,
            motivo: client.classificador.motivo,
            filialId: branches.get(client.id) ?? null,
        }
    }
    const manual = campaign.alocacao?.modo === "manual" ? (campaign.alocacao.vendedores ?? []).map(String) : []
    // Agente Atendente (ZC-90): sem responsável no destinatário — o vendedor vem da passagem do agente.
    const agente = campaign.alocacao?.modo === "agente"
    // A regra da carteira decide no envio: inativo e sem compra vão ao Bolsão mesmo com responsável aqui.
    const docs = audience.incluidos.flatMap((client, index) =>
        client.contatos
            .filter((contact) => contact.whatsappValido)
            .map((contact) => ({
                companyId: ctx.companyId,
                campaignId: campaign._id,
                clientId: new Types.ObjectId(client.id),
                contactId: new Types.ObjectId(contact.id),
                responsavelId: agente ? null : manual.length ? new Types.ObjectId(manual[index % manual.length]) : sellers.get(client.id) ? new Types.ObjectId(sellers.get(client.id)!) : null,
                status: "pendente",
                classificador: frozen(client),
            })),
    )
    await CampaignRecipient.deleteMany({ companyId: ctx.companyId, campaignId: campaign._id })
    if (docs.length) await CampaignRecipient.insertMany(docs, { ordered: false })
    return docs.length
}

export interface CampaignActionInput {
    /** Devolver: observação obrigatória. */
    observacao?: string
    /** Autoaprovação (quem criou ou submeteu aprova): justificativa obrigatória. */
    justificativa?: string
    /** Aprovar: versão revisada (`versao` do detalhe). Quem submeteu pode ter alterado a campanha depois (#293). */
    versao?: string
}

export async function runCampaignAction(ctx: CompanyContext, id: string, action: CampaignAction, extra: CampaignActionInput = {}): Promise<CampaignDetailDto> {
    const campaign = await findCampaign(ctx, id)
    const check = checkCampaignAction(action, {
        status: campaign.status,
        userId: ctx.auth.userId,
        submetidaPor: campaign.submetidaPor ? String(campaign.submetidaPor) : null,
        observacao: extra.observacao,
        authId: ctx.auth.authId,
        criadaPor: campaign.createdBy ?? null,
        justificativa: extra.justificativa,
    })
    if (!check.ok) throw new DomainError(check.status, check.message, check.code)
    if (action === "approve" && extra.versao && campaign.updatedAt && new Date(campaign.updatedAt).toISOString() !== extra.versao) {
        throw new DomainError(409, "A campanha foi alterada por quem a enviou enquanto você revisava. Revise de novo antes de aprovar.", "STALE_CAMPAIGN")
    }
    if (action === "start" || action === "resume") await assertDispatchInForce(ctx, campaign)
    if (isDispatchAction(action)) {
        await runDispatchAction(ctx, campaign, action)
        await publish(ctx, await findCampaign(ctx, id))
        return getCampaign(ctx, id)
    }
    const $set: Record<string, unknown> = { status: check.to }
    // Número de envio (ZC-37): conferido e gravado na submissão e na aprovação (fica fixo a partir da aprovação).
    const numberId = action === "submit" || action === "approve" ? await assertCampaignNumber(ctx, campaign) : null
    if (numberId) $set.whatsappNumberId = new Types.ObjectId(numberId)
    // Sem o limite de 24 h do número não há previsão de término: submeter e aprovar travam.
    const limite = numberId ? (await getChannelLimit(ctx, numberId)).limite : undefined
    if (action === "submit") {
        await assertSubmittable(ctx, campaign)
        const escopo = await audienceScope(ctx)
        const publico = await refreshAudience(ctx, segmentOf(campaign), productsOf(campaign), escopo)
        if (publico.contatos === 0) throw new DomainError(409, "O público está vazio: ajuste o segmento antes de submeter.", "EMPTY_AUDIENCE")
        $set.publicoEstimado = publico
        $set.escopoPublico = escopo
        $set.submetidaPor = new Types.ObjectId(ctx.auth.userId)
    }
    let recipients: number | undefined
    if (action === "approve") {
        // Aprovar = congelar o público; o motor de disparo envia a partir do início da agenda.
        const template = await assertCampaignTemplate(ctx, templateOf(campaign), numberId)
        // Alocação "Agente Atendente" (ZC-90): o agente precisa estar disponível na aprovação.
        if (campaign.alocacao?.modo === "agente") await assertSalesAgentAvailable(ctx.companyId)
        // Limites de gasto com WhatsApp (ZC-45): com o limite atingido e campanhas bloqueadas, não aprova (409).
        await assertSpendAllows({ companyId: String(ctx.companyId), whatsappNumberId: numberId ? String(numberId) : null, origem: "campanha", payload: "template" })
        recipients = await freezeRecipients(ctx, campaign)
        if (recipients === 0) throw new DomainError(409, "O público está vazio: ajuste o segmento antes de aprovar.", "EMPTY_AUDIENCE")
        // Limites do plano (ZC-12): o público inteiro precisa caber no saldo; o consumo acontece no disparo.
        try {
            await assertCampaignFitsPlan(String(ctx.companyId), recipients)
        } catch (error) {
            await CampaignRecipient.deleteMany({ companyId: ctx.companyId, campaignId: campaign._id })
            throw error
        }
        const value = templateOf(campaign) as CampaignTemplateValue
        const fixed = await loadFixedData(ctx.companyId, campaign)
        Object.assign($set, {
            "disparo.templateEnviado": value.nome,
            "disparo.textoEnviado": renderCommon(template.body.text, "body", value, fixed),
            "disparo.planoEnvio": toStoredPlan(plan(campaign, limite)),
            "disparo.pausa": null,
            "disparo.limitacao": null,
            "disparo.lease": null,
            "disparo.cursorEnvio": null,
        })
    }
    if (action === "return" || action === "withdraw") $set.submetidaPor = null
    const autoaprovacao = action === "approve" && check.autoaprovacao === true
    const acao = autoaprovacao ? "autoaprovar" : { submit: "submeter", approve: "aprovar", return: "devolver", withdraw: "retirar" }[action as "submit" | "approve" | "return" | "withdraw"]
    const observacao = autoaprovacao ? extra.justificativa?.trim() : extra.observacao
    const updated = (await Campaign.findOneAndUpdate(
        { _id: campaign._id, companyId: ctx.companyId, status: campaign.status },
        { $set, $push: { aprovacao: { acao, userId: new Types.ObjectId(ctx.auth.userId), observacao: observacao ?? null, em: new Date() } }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as ICampaign | null
    if (!updated) {
        // Corrida: outra pessoa mudou a campanha enquanto ela era aprovada — o público congelado é descartado.
        if (action === "approve") await CampaignRecipient.deleteMany({ companyId: ctx.companyId, campaignId: campaign._id })
        throw new DomainError(409, "A campanha foi alterada por outra pessoa. Atualize e tente novamente.", "STALE_CAMPAIGN")
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Campanha",
        entidadeId: id,
        acao: action === "approve" ? "APROVAR" : action === "return" ? "DEVOLVER" : "ATUALIZAR",
        antes: { status: campaign.status },
        depois: {
            status: updated.status,
            ...(observacao ? { observacao } : {}),
            ...(autoaprovacao ? { autoaprovacao: true } : {}),
            ...(recipients !== undefined ? { destinatarios: recipients } : {}),
        },
    })
    await publish(ctx, updated)
    return getCampaign(ctx, id)
}
