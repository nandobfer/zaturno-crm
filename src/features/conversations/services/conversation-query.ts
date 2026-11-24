import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { ConversationEvent } from "@/lib/db/models/ConversationEvent"
import { Lead } from "@/lib/db/models/Lead"
import { LOST_STAGE, OPT_OUT_STAGE } from "@/features/funnel/board"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { normalizeSearch } from "@/features/clients/utils/search"
import { accentInsensitivePattern, phoneDigits } from "@/lib/text/search"
import type { BolsaoCountQuery, ConversationListQuery } from "../schemas"
import { DomainError } from "@/lib/auth/company-route"
import type { BolsaoCountDto, ConversationDetailDto, ConversationListItemDto, ConversationListResponse, TimelineResponse } from "../types"
import { classifyConversation } from "../utils/queues"
import { unreadBelongsTo } from "../utils/unread"
import { stripWhatsAppFormatting } from "@/features/whatsapp/utils/whatsapp-markdown"
import { unreadForViewerFilter } from "./unread-filter"
import { conversationScopeFilter, findScopedConversation } from "./conversation-access"
import { buildMessageDtos } from "./message-dto"
import { conversationNumbers, numberOfConversation } from "./conversation-number"
import type { ConversationNumberDto } from "../types"

/**
 * Leitura do atendimento: lista com busca e filtros (Todas, Não lidas, Cotações, 24h
 * expirada, filial e responsável em cascata) no escopo, e a linha do tempo intercalando
 * mensagens e eventos.
 */

export interface Enrichment {
    contacts: Map<string, IContact>
    clients: Map<string, { razaoSocial: string; optOut: boolean }>
    names: Map<string, string>
    openQuoteClients: Set<string>
    leads: Map<string, string>
    /** Selo do número de WhatsApp de cada conversa (ZC-37). */
    numbers: Map<string, ConversationNumberDto>
}

async function enrich(companyId: string, conversations: IConversation[]): Promise<Enrichment> {
    const contactIds = conversations.map((c) => c.contactId)
    const clientIds = [...new Set(conversations.map((c) => c.clientId).filter(Boolean).map(String))].map((id) => new Types.ObjectId(id))
    const [contacts, clients, names, leads, numbers] = await Promise.all([
        contactIds.length ? Contact.find({ companyId, _id: { $in: contactIds } }).lean() : [],
        clientIds.length ? Client.find({ companyId, _id: { $in: clientIds } }).select("_id razaoSocial optOut").lean() : [],
        userDisplayNames(conversations.map((c) => c.responsavelId)),
        // Leads do cliente e, em conversa de contato não identificado, o lead sem cliente do contato.
        Lead.find({
            companyId,
            // Em andamento ou na Venda (fora só Perdido e Opt-out).
            etapa: { $nin: [LOST_STAGE, OPT_OUT_STAGE] },
            $or: [{ clientId: { $in: clientIds } }, { clientId: null, contactId: { $in: contactIds } }],
        })
            .select("_id clientId contactId")
            .lean(),
        conversationNumbers(companyId, conversations),
    ])
    const openQuotes = leads.length ? await Quote.find({ companyId, leadId: { $in: leads.map((l) => l._id) }, status: "aberta" }).select("leadId").lean() : []
    const leadClient = new Map(leads.filter((lead) => lead.clientId).map((lead) => [String(lead._id), String(lead.clientId)]))
    return {
        contacts: new Map((contacts as IContact[]).map((contact) => [String(contact._id), contact])),
        clients: new Map(clients.map((client) => [String(client._id), { razaoSocial: client.razaoSocial, optOut: Boolean(client.optOut) }])),
        names,
        openQuoteClients: new Set(openQuotes.map((quote) => leadClient.get(String(quote.leadId))).filter((id): id is string => Boolean(id))),
        leads: new Map(leads.map((lead) => [lead.clientId ? String(lead.clientId) : `contact:${String(lead.contactId)}`, String(lead._id)])),
        numbers,
    }
}

/**
 * Item da lista para quem olha (`viewerId`: a pessoa, ou a simulada no "visualizar como"). A prévia
 * sai sem os marcadores do WhatsApp (também as já gravadas); `naoLidasDoResponsavel` diz que a não
 * lida é do responsável, e não de quem olha.
 */
export function toConversationListItem(conversation: IConversation, en: Enrichment, now: Date, viewerId: string): ConversationListItemDto {
    const contact = en.contacts.get(String(conversation.contactId))
    const client = conversation.clientId ? en.clients.get(String(conversation.clientId)) : undefined
    const clientKey = conversation.clientId ? String(conversation.clientId) : ""
    const responsavelId = conversation.responsavelId ? String(conversation.responsavelId) : null
    return {
        id: String(conversation._id),
        contactId: String(conversation.contactId),
        clientId: conversation.clientId ? String(conversation.clientId) : null,
        nome: contact?.nome ?? "Contato",
        razaoSocial: client?.razaoSocial ?? null,
        celular: contact?.celular ?? null,
        previa: stripWhatsAppFormatting(conversation.ultimaMensagemPrevia ?? ""),
        previaTipo: conversation.ultimaMensagemTipo ?? null,
        ultimaMensagemEm: conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm).toISOString() : null,
        naoLidas: (conversation.naoLidas ?? []).reduce((sum, item) => sum + (item.total ?? 0), 0),
        naoLidasDoResponsavel: !unreadBelongsTo(responsavelId, viewerId),
        responsavelId,
        responsavelNome: conversation.responsavelId ? (en.names.get(String(conversation.responsavelId)) ?? null) : null,
        optOut: Boolean(client?.optOut || contact?.optOutEm),
        naoIdentificado: !conversation.clientId,
        janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm).toISOString() : null,
        filas: classifyConversation({ ...conversation, responsavelId: conversation.responsavelId ? String(conversation.responsavelId) : null, hasOpenQuote: en.openQuoteClients.has(clientKey) }, now),
        bolsao: !conversation.responsavelId && Boolean(conversation.bolsaoDesde),
        bolsaoMotivo: !conversation.responsavelId && conversation.bolsaoDesde ? (conversation.bolsaoMotivo ?? null) : null,
        agente: conversation.agente?.status ?? null,
        numero: numberOfConversation(en.numbers, conversation),
    }
}

const encodeCursor = (c: IConversation) => Buffer.from(JSON.stringify([c.ultimaMensagemEm ? new Date(c.ultimaMensagemEm).toISOString() : null, String(c._id)])).toString("base64url")

function decodeCursor(cursor?: string): [Date | null, string] | null {
    if (!cursor) return null
    try {
        const [date, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as [string | null, string]
        return Types.ObjectId.isValid(id) ? [date ? new Date(date) : null, id] : null
    } catch {
        return null
    }
}

/**
 * Filtro de responsável: as conversas de cada responsável ("sem" = sem responsável) e,
 * com o Bolsão visível, as do Bolsão de clientes em que ele é o vendedor da carteira ou o
 * responsável de um lead em andamento no Funil. A conversa continua no Bolsão (sem dono).
 */
async function responsavelFilter(ctx: CompanyContext, responsavel: string[]): Promise<Record<string, unknown>> {
    const owners = { responsavelId: { $in: responsavel.map((id) => (id === "sem" ? null : new Types.ObjectId(id))) } }
    const ids = responsavel.filter((id) => id !== "sem").map((id) => new Types.ObjectId(id))
    if (!ids.length || !ctx.can("conversations.bolsao")) return owners
    const [clients, leads] = await Promise.all([
        Client.find({ companyId: ctx.companyId, vendedorId: { $in: ids } }).select("_id").lean(),
        Lead.find({ companyId: ctx.companyId, ...OPEN_LEAD_FILTER, responsavelId: { $in: ids }, clientId: { $ne: null } }).select("clientId").lean(),
    ])
    const clientIds = [...new Set([...clients.map((c) => String(c._id)), ...leads.map((l) => String(l.clientId))])].map((id) => new Types.ObjectId(id))
    return clientIds.length ? { $or: [owners, { ...BOLSAO_FILTER, clientId: { $in: clientIds } }] } : owners
}

/** Condições da lista (escopo + filtros + busca), sem o cursor. Reaproveitada por "Selecionar todas". */
export async function buildConversationListFilter(ctx: CompanyContext, query: Omit<ConversationListQuery, "cursor" | "limit">, now: Date = new Date()): Promise<Record<string, unknown>[]> {
    const and: Record<string, unknown>[] = [await conversationScopeFilter(ctx)]
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    if (query.responsavel?.length) and.push(await responsavelFilter(ctx, query.responsavel))
    // Número de WhatsApp da conversa (ZC-37); "sem" = conversas antigas sem número.
    if (query.numero?.length) and.push({ whatsappNumberId: { $in: query.numero.map((id) => (id === "sem" ? null : new Types.ObjectId(id))) } })
    // "Minhas": a pessoa (no "visualizar como", a simulada) é a responsável.
    if (query.minhas) and.push({ responsavelId: new Types.ObjectId(ctx.auth.subjectId) })
    // "Não lidas": só as pendências de quem olha (sem responsável ou com ela como responsável).
    if (query.filtro === "nao_lidas") and.push(unreadForViewerFilter(ctx.auth.subjectId))
    if (query.filtro === "janela_expirada") and.push({ janelaExpiraEm: { $ne: null, $lte: now } })
    // Filtro "Com o agente" (`agente=` na URL): atendendo, passadas ou todas.
    if (query.agente === "atendendo") and.push({ "agente.status": "atendendo" })
    else if (query.agente === "passadas") and.push({ "agente.status": "passada" })
    else if (query.agente === "todas") and.push({ "agente.status": { $in: ["atendendo", "passada"] } })
    if (query.filtro === "bolsao") {
        if (!ctx.can("conversations.bolsao")) throw new DomainError(403, "Você não tem permissão para ver o Bolsão")
        and.push(BOLSAO_FILTER)
        if (query.cidade?.length) and.push(await clientCityFilter(ctx.companyId, query.cidade))
    }
    if (query.filtro === "cotacoes") {
        const quoteLeads = await Quote.find({ companyId: ctx.companyId, status: "aberta" }).select("clientId").lean()
        and.push({ clientId: { $in: [...new Set(quoteLeads.map((q) => String(q.clientId)))].map((id) => new Types.ObjectId(id)) } })
    }
    if (query.busca) {
        const term = normalizeSearch(query.busca)
        const digits = phoneDigits(query.busca)
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const phone = digits ? [{ celular: { $regex: digits } }, { telefone: { $regex: digits } }] : []
        const [contacts, clients, spoken] = await Promise.all([
            // Nome do contato sem diferenciar acento; telefone (celular ou fixo) em qualquer formato.
            Contact.find({ companyId: ctx.companyId, $or: [{ nome: { $regex: accentInsensitivePattern(term) ?? "", $options: "i" } }, ...phone] }).select("_id").limit(500).lean(),
            Client.find({ companyId: ctx.companyId, busca: new RegExp(escaped) }).select("_id").limit(500).lean(),
            // O que o cliente falou nos áudios transcritos.
            term.length >= 2 ? Message.find({ companyId: ctx.companyId, direcao: "entrada", transcricaoBusca: new RegExp(escaped) }).select("conversationId").sort({ enviadaEm: -1 }).limit(500).lean() : Promise.resolve([]),
        ])
        const spokenIds = [...new Set(spoken.map((row) => String(row.conversationId)))].map((id) => new Types.ObjectId(id))
        and.push({ $or: [{ contactId: { $in: contacts.map((c) => c._id) } }, { clientId: { $in: clients.map((c) => c._id) } }, ...(spokenIds.length ? [{ _id: { $in: spokenIds } }] : [])] })
    }
    return and
}

export async function listConversations(ctx: CompanyContext, query: ConversationListQuery): Promise<ConversationListResponse> {
    await dbConnect()
    const now = new Date()
    const and = await buildConversationListFilter(ctx, query, now)
    const cursor = decodeCursor(query.cursor)
    if (cursor) {
        and.push(
            cursor[0]
                ? { $or: [{ ultimaMensagemEm: { $lt: cursor[0] } }, { ultimaMensagemEm: cursor[0], _id: { $lt: new Types.ObjectId(cursor[1]) } }, { ultimaMensagemEm: null }] }
                : { ultimaMensagemEm: null, _id: { $lt: new Types.ObjectId(cursor[1]) } },
        )
    }
    const rows = (await Conversation.find({ $and: and }).sort({ ultimaMensagemEm: -1, _id: -1 }).limit(query.limit + 1).lean()) as IConversation[]
    const hasMore = rows.length > query.limit
    const page = hasMore ? rows.slice(0, query.limit) : rows
    const en = await enrich(ctx.companyId, page)
    return { items: page.map((c) => toConversationListItem(c, en, now, ctx.auth.subjectId)), nextCursor: hasMore ? encodeCursor(page[page.length - 1]!) : null }
}

/** Ids de TODAS as conversas do filtro atual (seleção em lote), na ordem da lista. */
export async function listConversationIds(ctx: CompanyContext, query: Omit<ConversationListQuery, "cursor" | "limit">): Promise<string[]> {
    await dbConnect()
    const rows = await Conversation.find({ $and: await buildConversationListFilter(ctx, query) }).sort({ ultimaMensagemEm: -1, _id: -1 }).select("_id").lean()
    return rows.map((row) => String(row._id))
}

/** Conversas do Bolsão: sem responsável e marcadas pela regra da carteira. */
const BOLSAO_FILTER = { responsavelId: null, bolsaoDesde: { $ne: null } }

/**
 * Filtro de cidade do Bolsão (issue #245): conversas de clientes com a cidade do cadastro entre as
 * escolhidas. Contato não identificado (sem cliente) nunca casa.
 */
async function clientCityFilter(companyId: string, cidades: readonly string[]): Promise<Record<string, unknown>> {
    // ponytail: busca todos os clientes da empresa nessas cidades (não só os do Bolsão) e passa os ids em `$in`;
    // se cidades grandes deixarem a lista lenta, cruzar antes com os `clientId` das conversas do Bolsão.
    // Espaço sobrando nas pontas do cadastro não impede o casamento (as opções do seletor já vêm aparadas).
    const patterns = cidades.map((cidade) => new RegExp(`^\\s*${cidade.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`))
    const clients = await Client.find({ companyId, cidade: { $in: patterns } }).select("_id").lean()
    return { clientId: { $in: clients.map((client) => client._id) } }
}

/**
 * Contador do chip "Bolsão": escopo do usuário + filiais e cidades selecionadas (sem busca nem chip). Traz
 * as cidades dos clientes com conversa no Bolsão (sem o filtro de cidade), em ordem alfabética.
 */
export async function countBolsao(ctx: CompanyContext, query: BolsaoCountQuery): Promise<BolsaoCountDto> {
    if (!ctx.can("conversations.bolsao")) throw new DomainError(403, "Você não tem permissão para ver o Bolsão")
    await dbConnect()
    const and: Record<string, unknown>[] = [await conversationScopeFilter(ctx), BOLSAO_FILTER]
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    const clientIds = (await Conversation.distinct("clientId", { $and: [...and, { clientId: { $ne: null } }] })) as Types.ObjectId[]
    const cities = clientIds.length ? ((await Client.distinct("cidade", { companyId: ctx.companyId, _id: { $in: clientIds } })) as Array<string | null>) : []
    const cidades = [...new Set(cities.map((city) => city?.trim() ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"))
    const filtered = query.cidade?.length ? [...and, await clientCityFilter(ctx.companyId, query.cidade)] : and
    return { total: await Conversation.countDocuments({ $and: filtered }), cidades }
}

export async function getConversationDetail(ctx: CompanyContext, conversationId: string): Promise<ConversationDetailDto> {
    const conversation = await findScopedConversation(ctx, conversationId)
    const en = await enrich(ctx.companyId, [conversation])
    return {
        ...toConversationListItem(conversation, en, new Date(), ctx.auth.subjectId),
        filialId: conversation.filialId ? String(conversation.filialId) : null,
        leadId: (conversation.clientId ? en.leads.get(String(conversation.clientId)) : en.leads.get(`contact:${String(conversation.contactId)}`)) ?? null,
        assumidaEm: conversation.assumidaEm ? new Date(conversation.assumidaEm).toISOString() : null,
    }
}

/** Linha do tempo paginada para trás: mensagens e pílulas intercaladas por data. */
export async function getTimeline(ctx: CompanyContext, conversationId: string, antes: Date | undefined, limit: number): Promise<TimelineResponse> {
    const conversation = await findScopedConversation(ctx, conversationId)
    const dateFilter = antes ? { $lt: antes } : undefined
    const messages = await Message.find({ companyId: ctx.companyId, conversationId: conversation._id, ...(dateFilter ? { enviadaEm: dateFilter } : {}) }).sort({ enviadaEm: -1 }).limit(limit + 1).lean()
    const hasMore = messages.length > limit
    const page = hasMore ? messages.slice(0, limit) : messages
    const oldest = page[page.length - 1]?.enviadaEm
    // Só filtra por data quando há limite; `em: {}` quebra o cast do Mongoose (CastError → 500).
    const eventDate = { ...(hasMore && oldest ? { $gte: oldest } : {}), ...(dateFilter ?? {}) }
    const events = await ConversationEvent.find({
        companyId: ctx.companyId,
        conversationId: conversation._id,
        ...(Object.keys(eventDate).length > 0 ? { em: eventDate } : {}),
    }).lean()
    // Autor pelo `userId` gravado, sem depender de vínculo atual com a empresa.
    const [names, messageDtos] = await Promise.all([userDisplayNames(events.map((e) => e.userId)), buildMessageDtos(ctx.companyId, conversation._id, page as IMessage[])])
    const items = [
        ...messageDtos,
        ...events.map((e) => ({
            kind: "event" as const,
            id: String(e._id),
            tipo: e.tipo,
            dados: e.dados ?? {},
            userNome: e.userId ? (names.get(String(e.userId)) ?? null) : null,
            em: new Date(e.em).toISOString(),
        })),
    ].sort((a, b) => a.em.localeCompare(b.em))
    return { items, hasMore }
}
