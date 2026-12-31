import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Campaign } from "@/lib/db/models/Campaign"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Conversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { searchRegex } from "@/features/clients/utils/search"
import { accentInsensitivePattern, phoneDigits } from "@/lib/text/search"
import { purchaseTags, type PurchaseTag } from "@/features/clients/constants"
import { clientPurchaseStatus, getPurchaseRules } from "@/features/clients/services/purchase-status-service"
import { getPurchaseProfile } from "@/features/clients/services/purchase-profile-service"
import { closedCampaignFilter } from "@/features/campaigns/utils/campaign-situation"
import { OUTCOME_KEYS, SALE_STAGE, isOpenStage, kanbanColumns } from "../board"
import { getFunnelBoard } from "./funnel-board-service"
import type { LeadListQuery } from "../schemas"
import type { FunnelDto, LeadCardDto, LeadEventDto } from "../types"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { CustomFieldDto, CustomFieldValue, CustomFieldValues } from "@/features/custom-fields/types"
import { marketingLeadCondition, originBadges } from "@/features/marketing/services/journey-query"
import type { LeadOriginBadgeDto } from "@/features/marketing/types"
import { effectiveInterest } from "../utils/interest"
import { findScopedLead, leadScopeFilter } from "./lead-access"

/**
 * Leitura do funil: cards por coluna no escopo, contagens,
 * total "Em cotação" e desfechos separados. Filtros só restringem dentro do escopo.
 */

const MAX_LEADS = 3000
/** Cards carregados por etapa do quadro; o total da coluna é a contagem real. */
export const MAX_LEADS_PER_STAGE = 3000

export async function buildLeadFilter(ctx: CompanyContext, query: LeadListQuery): Promise<Record<string, unknown>> {
    const and: Record<string, unknown>[] = [await leadScopeFilter(ctx)]
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    if (query.campanha?.length) and.push({ campanhaOrigemId: { $in: query.campanha.map((id) => new Types.ObjectId(id)) } })
    if (query.responsavel?.length) {
        and.push({ responsavelId: { $in: query.responsavel.map((id) => (id === "sem" ? null : new Types.ObjectId(id))) } })
    }
    if (query.de || query.ate) {
        and.push({ ultimaMovimentacaoEm: { ...(query.de ? { $gte: query.de } : {}), ...(query.ate ? { $lte: query.ate } : {}) } })
    }
    const regex = query.busca ? searchRegex(query.busca) : null
    if (regex) {
        // Busca pelo cliente; pelo nome do contato nos leads sem cliente; e pelo telefone (celular ou
        // fixo) de QUALQUER contato: o do cliente encontra o lead do cliente, o de origem encontra o lead.
        const digits = phoneDigits(query.busca)
        const phone = digits ? [{ celular: { $regex: digits } }, { telefone: { $regex: digits } }] : []
        const [clients, contacts] = await Promise.all([
            Client.find({ companyId: ctx.companyId, busca: regex }).select("_id").limit(MAX_LEADS).lean(),
            Contact.find({ companyId: ctx.companyId, $or: [{ clientId: null, nome: { $regex: accentInsensitivePattern(query.busca) ?? "", $options: "i" } }, ...phone] })
                .select("_id clientId")
                .limit(MAX_LEADS)
                .lean(),
        ])
        const clientIds = [...clients.map((client) => client._id), ...contacts.flatMap((contact) => (contact.clientId ? [contact.clientId] : []))]
        and.push({ $or: [{ clientId: { $in: clientIds } }, { contactId: { $in: contacts.map((contact) => contact._id) } }] })
    }
    if (query.campanhaEncerrada) {
        // Encerrada = abortada ou envios concluídos com a data fim do período já passada.
        const closed = await Campaign.find({ companyId: ctx.companyId, ...closedCampaignFilter() }).select("_id").lean()
        const ids = closed.map((campaign) => campaign._id)
        and.push(query.campanhaEncerrada === "sim" ? { campanhaOrigemId: { $in: ids } } : { campanhaOrigemId: { $nin: ids } })
    }
    const marketing = await marketingLeadCondition(ctx, query)
    if (marketing) and.push(marketing)
    return { $and: and }
}

/** Dados do cliente que o card mostra (ZC-46). */
interface CardClient {
    razaoSocial: string
    documento: string | null
    cidade: string | null
    uf: string | null
    /** Só as chaves dos campos do card, com valor. */
    campos: CustomFieldValues
}

interface CardConversation {
    id: string
    ultimaMensagemEm: Date | null
    janelaExpiraEm: Date | null
}

export interface CardContext {
    clients: Map<string, CardClient>
    /** Telefone do contato principal de cada cliente (só com `clients.view`). */
    phones: Map<string, string>
    /** Tags de perfil de compra de cada cliente (issue #4). */
    tags: Map<string, PurchaseTag[]>
    contacts: Map<string, { nome: string; celular: string | null }>
    /** Conversa por cliente (`client:{id}`) e por contato (`contact:{id}`). */
    names: Map<string, string>
    conversations: Map<string, CardConversation>
    campaignNames: Map<string, string>
    /** Soma das cotações abertas (valor do card nas colunas em andamento). */
    openTotals: Map<string, number>
    /** Total da cotação aceita mais recente: a conversão atual (lead reaberto e convertido de novo não soma a anterior). */
    acceptedTotals: Map<string, { total: number; em: number }>
    openQuotes: Set<string>
    /** Leads com cotação aberta montada pelo Agente Vendedor (selo no card). */
    agentQuotes: Set<string>
    closedCampaigns: Set<string>
    /** Selo da origem publicitária por lead (vazio sem `marketing.view`). */
    origins: Map<string, LeadOriginBadgeDto>
    now: Date
}

export function toCard(lead: ILead, cc: CardContext): LeadCardDto {
    const id = String(lead._id)
    const clientId = lead.clientId ? String(lead.clientId) : null
    const contactId = lead.contactId ? String(lead.contactId) : null
    const contact = contactId ? cc.contacts.get(contactId) : undefined
    const client = clientId ? cc.clients.get(clientId) : undefined
    const conversation = (clientId ? cc.conversations.get(`client:${clientId}`) : undefined) ?? (contactId ? cc.conversations.get(`contact:${contactId}`) : undefined)
    return {
        id,
        clientId,
        contactId,
        razaoSocial: clientId ? (client?.razaoSocial ?? "Cliente removido") : (contact?.nome ?? "Contato removido"),
        tags: clientId ? (cc.tags.get(clientId) ?? []) : [],
        celular: clientId ? null : (contact?.celular ?? null),
        semCliente: !clientId,
        etapa: lead.etapa,
        ordem: lead.ordem,
        interesse: effectiveInterest({
            stored: lead.interesse,
            etapa: lead.etapa,
            respondeuEm: lead.respondeuEm,
            hasOpenQuote: cc.openQuotes.has(id),
            ultimaMovimentacaoEm: lead.ultimaMovimentacaoEm,
            now: cc.now,
        }),
        // Em andamento: as cotações abertas; na Venda: a cotação aceita.
        valorCotacao: isOpenStage(lead.etapa) ? (cc.openTotals.get(id) ?? null) : lead.etapa === SALE_STAGE ? (cc.acceptedTotals.get(id)?.total ?? null) : null,
        temCotacaoAberta: cc.openQuotes.has(id),
        cotacaoDoAgente: cc.agentQuotes.has(id),
        respondeu: Boolean(lead.respondeuEm),
        responsavelId: lead.responsavelId ? String(lead.responsavelId) : null,
        responsavelNome: lead.responsavelId ? (cc.names.get(String(lead.responsavelId)) ?? null) : null,
        conversationId: conversation?.id ?? null,
        filialId: lead.filialId ? String(lead.filialId) : null,
        campanhaOrigemId: lead.campanhaOrigemId ? String(lead.campanhaOrigemId) : null,
        campanhaEncerrada: lead.campanhaOrigemId ? cc.closedCampaigns.has(String(lead.campanhaOrigemId)) : false,
        motivoPerda: lead.motivoPerda ?? null,
        ultimaMovimentacaoEm: new Date(lead.ultimaMovimentacaoEm).toISOString(),
        documento: client?.documento ?? null,
        cidade: client?.cidade ?? null,
        uf: client?.uf ?? null,
        telefone: clientId ? (cc.phones.get(clientId) ?? null) : null,
        campanhaNome: lead.campanhaOrigemId ? (cc.campaignNames.get(String(lead.campanhaOrigemId)) ?? null) : null,
        ultimaMensagemEm: conversation?.ultimaMensagemEm?.toISOString() ?? null,
        janelaExpiraEm: conversation?.janelaExpiraEm?.toISOString() ?? null,
        camposFunil: client?.campos ?? {},
        garimpagem: lead.garimpagem
            ? {
                  runId: String(lead.garimpagem.runId),
                  desqualificacao: lead.garimpagem.desqualificacao
                      ? {
                            motivoId: String(lead.garimpagem.desqualificacao.motivoId),
                            texto: lead.garimpagem.desqualificacao.texto,
                            acao: lead.garimpagem.desqualificacao.acao,
                            em: new Date(lead.garimpagem.desqualificacao.em).toISOString(),
                        }
                      : null,
              }
            : null,
        origemMarketing: cc.origins.get(id) ?? null,
    }
}

export interface CardContextOptions {
    /** Campos personalizados do card (`usos.funil`) que a pessoa pode ver; vazio na Lista. */
    fields?: readonly CustomFieldDto[]
    /** Traz o telefone do contato principal do cliente (`clients.view`). */
    contatos?: boolean
    /** Quem lê, para o selo da origem publicitária (`marketing.view`); ausente = sem selo. */
    leitor?: Pick<CompanyContext, "can">
}

/** Campos do card do funil: os visíveis à pessoa (permissão do campo) com o uso "Card do funil" ligado. */
export async function funnelCardFields(ctx: Pick<CompanyContext, "companyId" | "can">): Promise<CustomFieldDto[]> {
    return (await getVisibleCustomFields(ctx, "clientes")).filter((def) => def.usos.funil)
}

/** Opções do card para quem lê: campos do card e telefone conforme as permissões. */
export async function cardOptionsFor(ctx: CompanyContext): Promise<CardContextOptions> {
    return { fields: await funnelCardFields(ctx), contatos: ctx.can("clients.view"), leitor: ctx }
}

const hasValue = (value: CustomFieldValue | undefined) => value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)

const newer = (a: Date | null | undefined, b: Date | null | undefined) => (a ? new Date(a).getTime() : 0) > (b ? new Date(b).getTime() : -1)

export async function loadCardContext(companyId: string, leads: ILead[], options: CardContextOptions = {}): Promise<CardContext> {
    const fields = options.fields ?? []
    const camposSelect = fields.map((def) => ` campos.${def.chave}`).join("")
    const clientIds = [...new Set(leads.filter((lead) => lead.clientId).map((lead) => String(lead.clientId)))].map((id) => new Types.ObjectId(id))
    const contactIds = [...new Set(leads.filter((lead) => !lead.clientId && lead.contactId).map((lead) => String(lead.contactId)))].map((id) => new Types.ObjectId(id))
    const leadIds = leads.map((lead) => lead._id)
    const campaignIds = [...new Set(leads.map((lead) => lead.campanhaOrigemId).filter(Boolean).map(String))].map((id) => new Types.ObjectId(id))
    const conversationOr = [
        ...(clientIds.length ? [{ clientId: { $in: clientIds } }] : []),
        ...(contactIds.length ? [{ contactId: { $in: contactIds } }] : []),
    ]
    // Uma consulta de contatos: os dos leads sem cliente e o principal de cada cliente (telefone do card).
    const contactOr = [
        ...(contactIds.length ? [{ _id: { $in: contactIds } }] : []),
        ...(options.contatos && clientIds.length ? [{ clientId: { $in: clientIds }, principal: true, arquivadoEm: null }] : []),
    ]
    const [clients, contacts, names, conversations, quotes, campaigns, closedCampaigns] = await Promise.all([
        clientIds.length
            ? Client.find({ companyId, _id: { $in: clientIds } })
                  .select(`_id razaoSocial documento cidade uf filialId ultimaCompraEm primeiraCompraEm frequenciaCompra12mDias frequenciaCompra24mDias${camposSelect}`)
                  .lean()
            : [],
        contactOr.length ? Contact.find({ companyId, $or: contactOr }).select("_id clientId nome celular telefone principal").lean() : [],
        userDisplayNames(leads.map((lead) => lead.responsavelId)),
        conversationOr.length ? Conversation.find({ companyId, $or: conversationOr }).select("_id clientId contactId ultimaMensagemEm janelaExpiraEm").lean() : [],
        leadIds.length ? Quote.find({ companyId, leadId: { $in: leadIds }, status: { $in: ["aberta", "aceita"] } }).select("leadId total status origem aceitaEm").lean() : [],
        campaignIds.length ? Campaign.find({ companyId, _id: { $in: campaignIds } }).select("_id nome").lean() : [],
        campaignIds.length ? Campaign.find({ companyId, _id: { $in: campaignIds }, ...closedCampaignFilter() }).select("_id").lean() : [],
    ])
    // Tags de perfil: a situação de compra pela regra da filial do cliente e a configuração da empresa.
    const [rules, profile] = clients.length ? await Promise.all([getPurchaseRules(companyId), getPurchaseProfile(companyId)]) : [null, null]
    const tags = new Map(
        rules && profile
            ? clients.map((client) => [
                  String(client._id),
                  purchaseTags(
                      {
                          status: clientPurchaseStatus(rules, client.filialId, client.ultimaCompraEm).status,
                          ultimaCompraEm: client.ultimaCompraEm,
                          primeiraCompraEm: client.primeiraCompraEm,
                          frequencia12m: client.frequenciaCompra12mDias,
                          frequencia24m: client.frequenciaCompra24mDias,
                      },
                      profile,
                  ),
              ])
            : [],
    )
    const openTotals = new Map<string, number>()
    const acceptedTotals = new Map<string, { total: number; em: number }>()
    const openQuotes = new Set<string>()
    const agentQuotes = new Set<string>()
    for (const quote of quotes) {
        const key = String(quote.leadId)
        if (quote.status === "aceita") {
            const em = quote.aceitaEm ? new Date(quote.aceitaEm).getTime() : 0
            if (em >= (acceptedTotals.get(key)?.em ?? -1)) acceptedTotals.set(key, { total: quote.total ?? 0, em })
        }
        if (quote.status === "aberta") {
            openTotals.set(key, (openTotals.get(key) ?? 0) + (quote.total ?? 0))
            openQuotes.add(key)
        }
        if (quote.status === "aberta" && quote.origem === "agente") agentQuotes.add(key)
    }
    // Conversa por cliente e por contato: a de mensagem mais recente (a empresa pode ter vários números).
    const conversationMap = new Map<string, CardConversation>()
    for (const conversation of conversations) {
        const fact: CardConversation = {
            id: String(conversation._id),
            ultimaMensagemEm: conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm) : null,
            janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm) : null,
        }
        const keys = [...(conversation.clientId ? [`client:${String(conversation.clientId)}`] : []), `contact:${String(conversation.contactId)}`]
        for (const key of keys) {
            const current = conversationMap.get(key)
            if (!current || newer(fact.ultimaMensagemEm, current.ultimaMensagemEm)) conversationMap.set(key, fact)
        }
    }
    const origins = options.leitor ? await originBadges(options.leitor, leads) : new Map<string, LeadOriginBadgeDto>()
    const leadContactIds = new Set(contactIds.map(String))
    const phones = new Map<string, string>()
    for (const contact of contacts) {
        const phone = contact.celular || contact.telefone
        if (options.contatos && contact.clientId && contact.principal && phone) phones.set(String(contact.clientId), phone)
    }
    return {
        clients: new Map(
            clients.map((client) => {
                const valores = (client.campos ?? {}) as Record<string, CustomFieldValue>
                return [
                    String(client._id),
                    {
                        razaoSocial: client.razaoSocial,
                        documento: client.documento ?? null,
                        cidade: client.cidade || null,
                        uf: client.uf || null,
                        campos: Object.fromEntries(fields.filter((def) => hasValue(valores[def.chave])).map((def) => [def.chave, valores[def.chave]!])),
                    },
                ]
            }),
        ),
        phones,
        tags,
        contacts: new Map(contacts.filter((contact) => leadContactIds.has(String(contact._id))).map((contact) => [String(contact._id), { nome: contact.nome, celular: contact.celular ?? null }])),
        names,
        conversations: conversationMap,
        campaignNames: new Map(campaigns.map((campaign) => [String(campaign._id), campaign.nome])),
        openTotals,
        acceptedTotals,
        openQuotes,
        agentQuotes,
        closedCampaigns: new Set(closedCampaigns.map((campaign) => String(campaign._id))),
        origins,
        now: new Date(),
    }
}

/** Nome exibido de cada lead: razão social do cliente ou, sem cliente, o nome do contato. */
export async function leadDisplayNames(companyId: string, leads: Array<Pick<ILead, "_id" | "clientId" | "contactId">>): Promise<Map<string, string>> {
    const clientIds = leads.map((lead) => lead.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const contactIds = leads.filter((lead) => !lead.clientId && lead.contactId).map((lead) => lead.contactId as Types.ObjectId)
    const [clients, contacts] = await Promise.all([
        clientIds.length ? Client.find({ companyId, _id: { $in: clientIds } }).select("_id razaoSocial").lean() : [],
        contactIds.length ? Contact.find({ companyId, _id: { $in: contactIds } }).select("_id nome").lean() : [],
    ])
    const clientName = new Map(clients.map((client) => [String(client._id), client.razaoSocial]))
    const contactName = new Map(contacts.map((contact) => [String(contact._id), contact.nome]))
    return new Map(
        leads.map((lead) => [
            String(lead._id),
            lead.clientId ? (clientName.get(String(lead.clientId)) ?? "Cliente") : (contactName.get(String(lead.contactId)) ?? "Contato sem cliente"),
        ]),
    )
}

export async function listFunnel(ctx: CompanyContext, query: LeadListQuery): Promise<FunnelDto> {
    await dbConnect()
    const [filter, board] = await Promise.all([buildLeadFilter(ctx, query), getFunnelBoard(ctx.companyId)])
    const kanban = kanbanColumns(board).map((column) => column.key)
    const isOutcome = (etapa: string) => (OUTCOME_KEYS as readonly string[]).includes(etapa)
    // Teto POR ETAPA (#303): com um teto único, a coluna de entrada cheia (ordens mais negativas) ocupava
    // todo o limite e esvaziava as outras. Desfechos trazem os mais recentes.
    const stages = await Promise.all(
        [...kanban, ...OUTCOME_KEYS].map(async (etapa) => {
            const where = { ...filter, etapa }
            const sort: Record<string, 1 | -1> = isOutcome(etapa) ? { ultimaMovimentacaoEm: -1, _id: 1 } : { ordem: 1, _id: 1 }
            const leads = (await Lead.find(where).sort(sort).limit(MAX_LEADS_PER_STAGE).lean()) as ILead[]
            const count = leads.length < MAX_LEADS_PER_STAGE ? leads.length : await Lead.countDocuments(where)
            return { etapa, leads, count }
        }),
    )
    const leads = stages.flatMap((stage) => stage.leads)
    const counts = new Map(stages.map((stage) => [stage.etapa, stage.count]))
    const options = await cardOptionsFor(ctx)
    const cc = await loadCardContext(ctx.companyId, leads, options)
    const cards = leads.map((lead) => toCard(lead, cc)).filter((card) => query.interesseMin === undefined || card.interesse >= query.interesseMin)

    const colunas: FunnelDto["colunas"] = Object.fromEntries(
        kanban.map((stage) => {
            let list = cards.filter((card) => card.etapa === stage)
            if (query.ordenar === "interesse") list = [...list].sort((a, b) => b.interesse - a.interesse || a.ordem - b.ordem)
            const emCotacao = list.reduce((sum, card) => sum + (card.valorCotacao ?? 0), 0)
            // ponytail: interesse é calculado (não gravado), então com esse filtro o total conta só os cards carregados.
            const total = query.interesseMin === undefined ? (counts.get(stage) ?? list.length) : list.length
            return [stage, { cards: list, total, emCotacao }]
        }),
    )
    const outcomes = (stage: string) => cards.filter((card) => card.etapa === stage).sort((a, b) => b.ultimaMovimentacaoEm.localeCompare(a.ultimaMovimentacaoEm))
    const camposCard = (options.fields ?? []).map((def) => ({ chave: def.chave, rotulo: def.rotulo, tipo: def.tipo, colunaFonte: def.colunaFonte }))
    return { colunas, desfechos: { perdido: outcomes("perdido"), opt_out: outcomes("opt_out") }, camposCard }
}

export async function getLeadCard(ctx: CompanyContext, leadId: string): Promise<LeadCardDto> {
    const lead = await findScopedLead(ctx, leadId)
    return toCard(lead, await loadCardContext(ctx.companyId, [lead], await cardOptionsFor(ctx)))
}

/** Lead do cliente para a ficha: o ativo, senão o mais recente; `null` sem lead ou sem acesso. */
export async function getClientLead(ctx: CompanyContext, clientId: string): Promise<LeadCardDto | null> {
    if (!ctx.can("funnel.view") || !Types.ObjectId.isValid(clientId)) return null
    await dbConnect()
    const filter = { ...(await leadScopeFilter(ctx)), clientId: new Types.ObjectId(clientId) }
    const lead = ((await Lead.findOne({ ...filter, ...OPEN_LEAD_FILTER }).lean()) ??
        (await Lead.findOne(filter).sort({ ultimaMovimentacaoEm: -1 }).lean())) as ILead | null
    if (!lead) return null
    return toCard(lead, await loadCardContext(ctx.companyId, [lead], await cardOptionsFor(ctx)))
}

export async function listLeadEvents(ctx: CompanyContext, leadId: string): Promise<LeadEventDto[]> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId)
    const events = await LeadEvent.find({ companyId: ctx.companyId, leadId: lead._id }).sort({ em: -1 }).limit(200).lean()
    const names = await userDisplayNames(events.map((event) => event.userId))
    return events.map((event) => ({
        id: String(event._id),
        tipo: event.tipo,
        de: event.de,
        para: event.para,
        caminho: event.caminho,
        userId: event.userId ? String(event.userId) : null,
        userNome: event.userId ? (names.get(String(event.userId)) ?? "Usuário removido") : null,
        justificativa: event.justificativa ?? null,
        em: new Date(event.em).toISOString(),
    }))
}

