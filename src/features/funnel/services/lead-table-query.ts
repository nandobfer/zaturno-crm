import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign } from "@/lib/db/models/Campaign"
import { Client } from "@/lib/db/models/Client"
import { Conversation } from "@/lib/db/models/Conversation"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { Quote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { CustomFieldDto, CustomFieldValue } from "@/features/custom-fields/types"
import { loadUnclosedQuotes } from "@/features/unclosed-quotes/services/unclosed-quotes-service"
import { unclosedFilterFromParams } from "@/features/unclosed-quotes/utils/unclosed-params"
import { quotesByLead, resolveUnclosedFilter, type ResolvedUnclosedFilter, type UnclosedQuote } from "@/features/unclosed-quotes/utils/unclosed-quotes"
import { todayBrasilia } from "@/features/campaigns/utils/purchase-period"
import type { LeadStage } from "../constants"
import { LOST_STAGE, kanbanColumns, type FunnelBoardDto } from "../board"
import { getFunnelBoard } from "./funnel-board-service"
import type { LeadSelection, LeadTableFilters, LeadTableQuery } from "../schemas"
import type { LeadRowDto } from "../types"
import { effectiveInterest } from "../utils/interest"
import {
    compareSortValues,
    idleBucketRange,
    idleDays,
    isCustomColumn,
    matchesQuoteFilter,
    MAX_TABLE_LEADS,
    parseTableSort,
    quoteValidity,
    stageRank,
    type QuoteValiditySituation,
    type SortValue,
    type TableSort,
} from "../utils/lead-table"
import { buildLeadFilter, leadDisplayNames, loadCardContext, toCard } from "./lead-query"
import { earliestOfferEnd, loadOfferEnds } from "./quote-offer-end"

/**
 * Visão Lista do funil. Os filtros que vivem no lead (escopo, filial, campanha,
 * responsável, datas, busca, etapa, dias parado) vão ao Mongo; os que dependem de cotação, conversa
 * ou do interesse efetivo são aplicados sobre uma projeção leve dos leads filtrados (até
 * `MAX_TABLE_LEADS`). A ordenação calcula só a chave da coluna pedida; a linha completa é montada
 * só para a página.
 */

const LIGHT_FIELDS = "_id companyId clientId contactId filialId etapa ordem responsavelId campanhaOrigemId interesse motivoPerda ultimaMovimentacaoEm ultimaAtribuicaoEm respondeuEm origemMarketing"

export type LightLead = ILead

interface QuoteFact {
    valor: number
    validaAte: Date | null
    origem: "envio" | "oferta" | null
    situacao: QuoteValiditySituation | null
    doAgente: boolean
}

interface ConversationFact {
    ultimaMensagemEm: Date | null
    janelaExpiraEm: Date | null
}

export interface TableFacts {
    quotes: Map<string, QuoteFact>
    conversations: Map<string, ConversationFact>
    now: Date
    /** Recortes da "Cotação não fechada" em vigor (sem o filtro, todos passam). */
    unclosed: ResolvedUnclosedFilter
    /** Cotações não fechadas por lead (carregadas quando o filtro ou a ordenação pedem); `null` = não carregadas. */
    unclosedByLead: Map<string, UnclosedQuote[]> | null
    /** Quadro da empresa (ordem das etapas na ordenação e rótulos). */
    board: FunnelBoardDto
}

const oid = (id: string) => new Types.ObjectId(id)

/**
 * Filtro Mongo da lista: o do kanban + etapa (padrão: as colunas do kanban da empresa; `todasEtapas` = sem
 * filtro de etapa, para os ids marcados) + dias parado.
 */
export async function buildTableFilter(ctx: CompanyContext, query: LeadTableFilters, now: Date, board: FunnelBoardDto, options: { todasEtapas?: boolean } = {}): Promise<Record<string, unknown>> {
    const base = await buildLeadFilter(ctx, { ...query, ordenar: "ordem" })
    const and = base.$and as Record<string, unknown>[]
    if (!options.todasEtapas) {
        const stages: LeadStage[] = query.etapa?.length ? query.etapa : kanbanColumns(board).map((column) => column.key)
        // "Não fechada": os leads Perdidos entram mesmo sem a etapa Perdido marcada.
        and.push({ etapa: { $in: query.cotacao === "nao_fechada" && !stages.includes(LOST_STAGE) ? [...stages, LOST_STAGE] : stages } })
    }
    if (query.parado) and.push({ ultimaMovimentacaoEm: idleBucketRange(query.parado, now) })
    return base
}

/** Cotações abertas por lead: soma, validade mais próxima (envio, senão fim da oferta) e selo do agente. */
async function loadQuoteFacts(companyId: string, leadIds: Types.ObjectId[], now: Date): Promise<Map<string, QuoteFact>> {
    const facts = new Map<string, QuoteFact>()
    if (!leadIds.length) return facts
    const quotes = await Quote.find({ companyId, leadId: { $in: leadIds }, status: "aberta" }).select("leadId total origem envios.validaAte envios.em itens.offerId").lean()
    const offerEnd = await loadOfferEnds(companyId, quotes)
    for (const quote of quotes) {
        const key = String(quote.leadId)
        const lastSend = [...(quote.envios ?? [])].sort((a, b) => new Date(b.em).getTime() - new Date(a.em).getTime())[0]
        const ofertaFim = earliestOfferEnd(quote, offerEnd)
        const validity = quoteValidity({ envioValidaAte: lastSend?.validaAte ?? null, ofertaFim }, now)
        const current = facts.get(key)
        const earliest = !current?.validaAte || (validity.validaAte && validity.validaAte.getTime() < current.validaAte.getTime()) ? validity : current
        facts.set(key, {
            valor: (current?.valor ?? 0) + (quote.total ?? 0),
            validaAte: earliest.validaAte,
            origem: earliest.origem,
            situacao: earliest.situacao,
            doAgente: Boolean(current?.doAgente) || quote.origem === "agente",
        })
    }
    return facts
}

const conversationKey = (lead: Pick<ILead, "clientId" | "contactId">) => (lead.clientId ? `client:${String(lead.clientId)}` : lead.contactId ? `contact:${String(lead.contactId)}` : null)

/** Conversa mais recente do cliente (ou do contato sem cliente): última mensagem e janela de 24 h. */
async function loadConversationFacts(companyId: string, leads: LightLead[]): Promise<Map<string, ConversationFact>> {
    const clientIds = [...new Set(leads.filter((lead) => lead.clientId).map((lead) => String(lead.clientId)))].map(oid)
    const contactIds = [...new Set(leads.filter((lead) => !lead.clientId && lead.contactId).map((lead) => String(lead.contactId)))].map(oid)
    const or = [...(clientIds.length ? [{ clientId: { $in: clientIds } }] : []), ...(contactIds.length ? [{ clientId: null, contactId: { $in: contactIds } }] : [])]
    const facts = new Map<string, ConversationFact>()
    if (!or.length) return facts
    const conversations = await Conversation.find({ companyId, $or: or }).select("clientId contactId ultimaMensagemEm janelaExpiraEm").lean()
    for (const conversation of conversations) {
        const key = conversation.clientId ? `client:${String(conversation.clientId)}` : `contact:${String(conversation.contactId)}`
        const current = facts.get(key)
        const time = conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm).getTime() : 0
        const currentTime = current?.ultimaMensagemEm ? current.ultimaMensagemEm.getTime() : -1
        if (current && currentTime >= time) continue
        facts.set(key, {
            ultimaMensagemEm: conversation.ultimaMensagemEm ? new Date(conversation.ultimaMensagemEm) : null,
            janelaExpiraEm: conversation.janelaExpiraEm ? new Date(conversation.janelaExpiraEm) : null,
        })
    }
    return facts
}

export async function loadTableFacts(companyId: string, leads: LightLead[], now: Date, board?: FunnelBoardDto): Promise<TableFacts> {
    const [quotes, conversations, resolvedBoard] = await Promise.all([loadQuoteFacts(companyId, leads.map((lead) => lead._id), now), loadConversationFacts(companyId, leads), board ?? getFunnelBoard(companyId)])
    return { quotes, conversations, now, unclosed: resolveUnclosedFilter(null, todayBrasilia(now)), unclosedByLead: null, board: resolvedBoard }
}

const conversationOf = (lead: LightLead, facts: TableFacts) => {
    const key = conversationKey(lead)
    return key ? facts.conversations.get(key) : undefined
}

export const windowOpen = (lead: LightLead, facts: TableFacts) => {
    const expires = conversationOf(lead, facts)?.janelaExpiraEm
    return Boolean(expires && expires.getTime() > facts.now.getTime())
}

const interestOf = (lead: LightLead, facts: TableFacts) =>
    effectiveInterest({
        stored: lead.interesse,
        etapa: lead.etapa,
        respondeuEm: lead.respondeuEm,
        hasOpenQuote: facts.quotes.has(String(lead._id)),
        ultimaMovimentacaoEm: lead.ultimaMovimentacaoEm,
        now: facts.now,
    })

/** Última mudança de etapa ou de responsável. */
export const lastChangeOf = (lead: Pick<ILead, "ultimaMovimentacaoEm" | "ultimaAtribuicaoEm">) => {
    const stage = new Date(lead.ultimaMovimentacaoEm).getTime()
    const assignment = lead.ultimaAtribuicaoEm ? new Date(lead.ultimaAtribuicaoEm).getTime() : 0
    return new Date(Math.max(stage, assignment))
}

/** Filtros que dependem de cotação, conversa e interesse efetivo. */
function matchesComputedFilters(lead: LightLead, query: LeadTableFilters, facts: TableFacts): boolean {
    if (query.cotacao && !matchesQuoteFilter(query.cotacao, facts.quotes.get(String(lead._id)) ?? null)) return false
    if (query.janela && windowOpen(lead, facts) !== (query.janela === "aberta")) return false
    if (query.interesseMin !== undefined && interestOf(lead, facts) < query.interesseMin) return false
    return true
}

async function namesById<T extends { _id: unknown }>(rows: T[], label: (row: T) => string): Promise<Map<string, string>> {
    return new Map(rows.map((row) => [String(row._id), label(row)]))
}

/** Valor de ordenação de cada lead para a coluna pedida (só busca o que a coluna precisa). */
async function sortValues(companyId: string, leads: LightLead[], sort: TableSort, facts: TableFacts, fields: CustomFieldDto[]): Promise<Map<string, SortValue>> {
    const values = new Map<string, SortValue>()
    const set = (pick: (lead: LightLead) => SortValue) => leads.forEach((lead) => values.set(String(lead._id), pick(lead)))
    const ids = (pick: (lead: LightLead) => unknown) => [...new Set(leads.map(pick).filter(Boolean).map(String))].filter((id) => Types.ObjectId.isValid(id)).map(oid)
    switch (sort.coluna) {
        case "cliente": {
            const names = await leadDisplayNames(companyId, leads)
            set((lead) => names.get(String(lead._id)) ?? null)
            break
        }
        case "etapa":
            set((lead) => stageRank(lead.etapa, facts.board))
            break
        case "responsavel": {
            const names = await userDisplayNames(leads.map((lead) => lead.responsavelId))
            set((lead) => (lead.responsavelId ? (names.get(String(lead.responsavelId)) ?? null) : null))
            break
        }
        case "filial": {
            const branches = await namesById(await Branch.find({ companyId, _id: { $in: ids((lead) => lead.filialId) } }).select("_id nome").lean(), (row) => String(row.nome ?? ""))
            set((lead) => (lead.filialId ? (branches.get(String(lead.filialId)) ?? null) : null))
            break
        }
        case "interesse":
            set((lead) => interestOf(lead, facts))
            break
        case "cotacao":
            set((lead) => facts.quotes.get(String(lead._id))?.valor ?? null)
            break
        case "cotacaoNaoFechada":
            set((lead) => facts.unclosedByLead?.get(String(lead._id))?.[0]?.enviadaEm.getTime() ?? null)
            break
        case "ultimaMovimentacao":
            set((lead) => lastChangeOf(lead).getTime())
            break
        case "diasParado":
            set((lead) => idleDays(lead.ultimaMovimentacaoEm, facts.now))
            break
        case "campanha": {
            const campaigns = await namesById(await Campaign.find({ companyId, _id: { $in: ids((lead) => lead.campanhaOrigemId) } }).select("_id nome").lean(), (row) => row.nome)
            set((lead) => (lead.campanhaOrigemId ? (campaigns.get(String(lead.campanhaOrigemId)) ?? null) : null))
            break
        }
        case "ultimaMensagem":
            set((lead) => conversationOf(lead, facts)?.ultimaMensagemEm?.getTime() ?? null)
            break
        case "janela":
            set((lead) => (windowOpen(lead, facts) ? 0 : 1))
            break
        default: {
            if (!isCustomColumn(sort.coluna)) break
            const chave = sort.coluna.slice("campo:".length)
            if (!fields.some((def) => def.chave === chave)) break
            const clients = await Client.find({ companyId, _id: { $in: ids((lead) => lead.clientId) } }).select(`_id campos.${chave}`).lean()
            const byClient = new Map(clients.map((client) => [String(client._id), (client.campos as Record<string, CustomFieldValue> | undefined)?.[chave] ?? null]))
            set((lead) => {
                const value = lead.clientId ? byClient.get(String(lead.clientId)) : null
                if (value === null || value === undefined) return null
                if (typeof value === "number") return value
                if (typeof value === "boolean") return value ? 1 : 0
                return Array.isArray(value) ? value.join(", ") : value
            })
        }
    }
    return values
}

/** Ordem do funil: etapa (na ordem do quadro da empresa) e, dentro dela, a ordem dos cards. */
const funnelOrder = (board: FunnelBoardDto) => (a: LightLead, b: LightLead) => stageRank(a.etapa, board) - stageRank(b.etapa, board) || a.ordem - b.ordem || String(a._id).localeCompare(String(b._id))

export async function sortLeads(companyId: string, leads: LightLead[], sort: TableSort | null, facts: TableFacts, fields: CustomFieldDto[]): Promise<LightLead[]> {
    if (!sort) return [...leads].sort(funnelOrder(facts.board))
    const values = await sortValues(companyId, leads, sort, facts, fields)
    return [...leads].sort((a, b) => compareSortValues(values.get(String(a._id)) ?? null, values.get(String(b._id)) ?? null, sort.direcao) || String(a._id).localeCompare(String(b._id)))
}

export interface ResolvedTable {
    leads: LightLead[]
    facts: TableFacts
    fields: CustomFieldDto[]
    /** O filtro passou do teto: só os primeiros `MAX_TABLE_LEADS` entram. */
    truncated: boolean
    /** "Não fechada" sem histórico de compras: a saída de quem comprou depois da cotação não foi aplicada. */
    cotacaoCompraIgnorada: boolean
}

/** Leads do filtro, já filtrados pelos campos calculados e ordenados (base da lista, do lote e da exportação). */
export async function resolveTableLeads(ctx: CompanyContext, query: LeadTableFilters, options: { now?: Date; ids?: string[] } = {}): Promise<ResolvedTable> {
    const now = options.now ?? new Date()
    const board = await getFunnelBoard(ctx.companyId)
    // "Não fechada": a regra comum devolve as cotações por lead; o filtro do Mongo restringe aos leads delas.
    const unclosedFilter = query.cotacao === "nao_fechada" ? resolveUnclosedFilter(unclosedFilterFromParams(query), todayBrasilia(now)) : null
    const unclosedData = unclosedFilter || parseTableSort(query.ordem)?.coluna === "cotacaoNaoFechada" ? await loadUnclosedQuotes(ctx.companyId, { now }) : null
    const unclosed = unclosedFilter ?? resolveUnclosedFilter(null, todayBrasilia(now))
    const unclosedByLead = unclosedData ? quotesByLead(unclosedData.porCliente, unclosed) : null
    const filter = await buildTableFilter(ctx, query, now, board, { todasEtapas: Boolean(options.ids) && !query.etapa?.length })
    if (unclosedFilter && unclosedByLead) (filter.$and as Record<string, unknown>[]).push({ _id: { $in: [...unclosedByLead.keys()].map(oid) } })
    if (options.ids) (filter.$and as Record<string, unknown>[]).push({ _id: { $in: options.ids.filter((id) => Types.ObjectId.isValid(id)).map(oid) } })
    const found = (await Lead.find(filter).select(LIGHT_FIELDS).sort({ _id: 1 }).limit(MAX_TABLE_LEADS + 1).lean()) as LightLead[]
    const truncated = found.length > MAX_TABLE_LEADS
    const candidates = truncated ? found.slice(0, MAX_TABLE_LEADS) : found
    const [facts, fields] = await Promise.all([loadTableFacts(ctx.companyId, candidates, now, board), getVisibleCustomFields(ctx, "clientes")])
    facts.unclosed = unclosed
    facts.unclosedByLead = unclosedByLead
    const filtered = candidates.filter((lead) => matchesComputedFilters(lead, query, facts))
    const leads = await sortLeads(ctx.companyId, filtered, parseTableSort(query.ordem), facts, fields)
    return { leads, facts, fields, truncated, cotacaoCompraIgnorada: Boolean(unclosedFilter && unclosedData?.compraIgnorada) }
}

/**
 * Leads de uma seleção de lote/exportação: os ids marcados (qualquer etapa, só no escopo) ou todos
 * os do filtro, refeito no servidor. `ordem` vale para a planilha.
 */
export async function resolveSelection(ctx: CompanyContext, selecao: LeadSelection, ordem?: string): Promise<ResolvedTable> {
    if (selecao.tipo === "ids") return resolveTableLeads(ctx, { ordem }, { ids: selecao.ids })
    return resolveTableLeads(ctx, ordem === undefined ? selecao.filtros : { ...selecao.filtros, ordem })
}

/**
 * Cotações não fechadas dos leads das linhas (coluna "Cotação não fechada"): as já carregadas pelo filtro ou pela
 * ordenação; senão, só dos clientes da página e só quando a coluna está visível.
 */
async function unclosedForRows(companyId: string, leads: LightLead[], facts: TableFacts, wanted: boolean): Promise<Map<string, UnclosedQuote[]>> {
    if (facts.unclosedByLead) return facts.unclosedByLead
    if (!wanted) return new Map()
    const clientIds = [...new Set(leads.filter((lead) => lead.clientId).map((lead) => String(lead.clientId)))]
    if (!clientIds.length) return new Map()
    const data = await loadUnclosedQuotes(companyId, { now: facts.now, clientIds })
    return quotesByLead(data.porCliente, facts.unclosed)
}

/** Mais recente + "+N" (as demais); `null` = sem cotação não fechada. */
function unclosedCell(quotes: UnclosedQuote[] | undefined): LeadRowDto["cotacaoNaoFechada"] {
    const latest = quotes?.[0]
    if (!latest) return null
    return { valor: latest.total, enviadaEm: latest.enviadaEm.toISOString(), situacao: latest.situacao, motivo: latest.motivoTexto, extras: quotes.length - 1 }
}

/** Linhas completas (para a página da lista e para a planilha). */
export async function buildLeadRows(ctx: CompanyContext, leads: LightLead[], facts: TableFacts, campos: CustomFieldDto[], options: { unclosed?: boolean } = {}): Promise<LeadRowDto[]> {
    if (!leads.length) return []
    const companyId = ctx.companyId
    const unclosedByLead = await unclosedForRows(companyId, leads, facts, options.unclosed === true)
    const clientIds = [...new Set(leads.filter((lead) => lead.clientId).map((lead) => String(lead.clientId)))].map(oid)
    const branchIds = [...new Set(leads.filter((lead) => lead.filialId).map((lead) => String(lead.filialId)))].map(oid)
    const campaignIds = [...new Set(leads.filter((lead) => lead.campanhaOrigemId).map((lead) => String(lead.campanhaOrigemId)))].map(oid)
    const camposSelect = campos.map((def) => `campos.${def.chave}`).join(" ")
    const [cc, clients, branches, campaigns] = await Promise.all([
        // A Lista tem as próprias colunas de campos (`campos`) e não mostra telefone: o card vem sem os campos
        // do kanban e sem a consulta do contato principal.
        loadCardContext(companyId, leads, { leitor: ctx }),
        clientIds.length ? Client.find({ companyId, _id: { $in: clientIds } }).select(`_id documento cidade uf ${camposSelect}`).lean() : [],
        branchIds.length ? Branch.find({ companyId, _id: { $in: branchIds } }).select("_id nome").lean() : [],
        campaignIds.length ? Campaign.find({ companyId, _id: { $in: campaignIds } }).select("_id nome").lean() : [],
    ])
    const clientById = new Map(clients.map((client) => [String(client._id), client]))
    const branchName = new Map(branches.map((branch) => [String(branch._id), String(branch.nome ?? "")]))
    const campaignName = new Map(campaigns.map((campaign) => [String(campaign._id), campaign.nome]))
    return leads.map((lead) => {
        const card = toCard(lead, cc)
        const client = lead.clientId ? clientById.get(String(lead.clientId)) : undefined
        const quote = facts.quotes.get(String(lead._id))
        const conversation = conversationOf(lead, facts)
        const valores = (client?.campos ?? {}) as Record<string, CustomFieldValue>
        return {
            ...card,
            documento: client?.documento ?? null,
            cidade: client?.cidade || null,
            uf: client?.uf || null,
            filialNome: lead.filialId ? (branchName.get(String(lead.filialId)) ?? null) : null,
            cotacao: quote
                ? { valor: quote.valor, validaAte: quote.validaAte?.toISOString() ?? null, origemValidade: quote.origem, situacao: quote.situacao, doAgente: quote.doAgente }
                : null,
            ultimaAlteracaoEm: lastChangeOf(lead).toISOString(),
            diasParado: idleDays(lead.ultimaMovimentacaoEm, facts.now),
            campanhaNome: lead.campanhaOrigemId ? (campaignName.get(String(lead.campanhaOrigemId)) ?? null) : null,
            ultimaMensagemEm: conversation?.ultimaMensagemEm?.toISOString() ?? null,
            janelaAberta: windowOpen(lead, facts),
            cotacaoNaoFechada: unclosedCell(unclosedByLead.get(String(lead._id))),
            campos: Object.fromEntries(campos.map((def) => [def.chave, valores[def.chave] ?? null])),
        }
    })
}

/** Campos personalizados pedidos que a pessoa pode ver. */
export const requestedFields = (fields: CustomFieldDto[], chaves: readonly string[] | undefined) => fields.filter((def) => chaves?.includes(def.chave))

export async function listFunnelTable(
    ctx: CompanyContext,
    query: LeadTableQuery,
): Promise<{ items: LeadRowDto[]; total: number; page: number; limit: number; truncated: boolean; cotacaoCompraIgnorada: boolean }> {
    await dbConnect()
    const { leads, facts, fields, truncated, cotacaoCompraIgnorada } = await resolveTableLeads(ctx, query)
    const start = (query.pagina - 1) * query.porPagina
    const items = await buildLeadRows(ctx, leads.slice(start, start + query.porPagina), facts, requestedFields(fields, query.campos), { unclosed: query.ncColuna === "1" })
    return { items, total: leads.length, page: query.pagina, limit: query.porPagina, truncated, cotacaoCompraIgnorada }
}
