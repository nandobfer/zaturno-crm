import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Lead } from "@/lib/db/models/Lead"
import { Proposal } from "@/lib/db/models/Proposal"
import { Quote } from "@/lib/db/models/Quote"
import type { LeadStage } from "@/features/funnel/constants"
import { earliestOfferEnd, loadOfferEnds } from "@/features/funnel/services/quote-offer-end"
import { quoteValidity } from "@/features/funnel/utils/lead-table"
import { lastPurchaseMonths, purchaseHistoryAvailability, type PurchaseHistoryAvailability } from "@/features/purchase-history/services/purchase-history-service"
import { classifyQuote, clientExits, type UnclosedQuote, type UnclosedQuoteInput } from "../utils/unclosed-quotes"

/**
 * Cotações não fechadas da empresa (GO-DEV-968, issue #244), já com a saída do cliente aplicada. Usado pelo
 * Segmento da campanha, pelos públicos prontos e pela Lista do funil: os três leem a MESMA lista e só depois
 * aplicam os recortes (`utils/unclosed-quotes.ts`), então devolvem os mesmos clientes para os mesmos recortes.
 * Sempre filtrado pelo `companyId`; o escopo de quem consulta é aplicado por quem chama.
 */

const FAILED = "falha"
/** Envio que chegou (ou está chegando) ao cliente: o com falha não conta. */
const deliveredSend = { envios: { $elemMatch: { status: { $ne: FAILED } } } }

interface SendRow {
    em: Date
    status: string
    validaAte?: Date | null
}

interface QuoteRow {
    _id: Types.ObjectId
    leadId: Types.ObjectId
    clientId: Types.ObjectId
    total?: number
    itens?: Array<{ productId?: Types.ObjectId | null; offerId?: Types.ObjectId | null }>
    envios?: SendRow[]
}

interface ProposalRow {
    quoteId: Types.ObjectId
    validaAte: Date
    substituidaEm?: Date | null
    envios?: SendRow[]
}

interface LeadRow {
    _id: Types.ObjectId
    etapa: LeadStage
    ultimaMovimentacaoEm: Date
    motivoPerda?: string | null
}

export interface UnclosedQuotesData {
    /** Cotações não fechadas por cliente, depois da regra de saída. */
    porCliente: Map<string, UnclosedQuote[]>
    /** Histórico de compras indisponível: a saída por compra NÃO foi aplicada (a tela avisa). */
    compraIgnorada: boolean
}

const delivered = (sends: SendRow[] | undefined) => (sends ?? []).filter((send) => send.status !== FAILED)
const latestOf = <T extends { em: Date }>(rows: T[]): T | null => rows.reduce<T | null>((best, row) => (!best || new Date(row.em).getTime() > new Date(best.em).getTime() ? row : best), null)

interface SentInfo {
    enviadaEm: Date
    validaAte: Date | null
}

/**
 * Envio mais recente entre a cotação e as propostas dela, e a validade correspondente:
 * - envio mais recente de PROPOSTA: o `validaAte` da proposta enviada mais recentemente que não foi
 *   substituída (sem nenhuma vigente, o da última enviada);
 * - senão, a conta da Lista: prazo do último envio da cotação ou, sem prazo, o fim da oferta mais próxima.
 */
function sentInfo(quote: QuoteRow, proposals: ProposalRow[], offerEnd: ReadonlyMap<string, Date>, now: Date): SentInfo | null {
    const quoteSend = latestOf(delivered(quote.envios))
    const sent = proposals.map((proposal) => ({ proposal, send: latestOf(delivered(proposal.envios)) })).filter((item): item is { proposal: ProposalRow; send: SendRow } => Boolean(item.send))
    const proposalSend = latestOf(sent.map((item) => ({ ...item, em: item.send.em })))
    if (!quoteSend && !proposalSend) return null
    if (proposalSend && (!quoteSend || new Date(proposalSend.em).getTime() > new Date(quoteSend.em).getTime())) {
        const vigentes = sent.filter((item) => !item.proposal.substituidaEm).map((item) => ({ ...item, em: item.send.em }))
        const chosen = latestOf(vigentes) ?? proposalSend
        return { enviadaEm: new Date(proposalSend.em), validaAte: new Date(chosen.proposal.validaAte) }
    }
    const validity = quoteValidity({ envioValidaAte: quoteSend!.validaAte ?? null, ofertaFim: earliestOfferEnd(quote, offerEnd) }, now)
    return { enviadaEm: new Date(quoteSend!.em), validaAte: validity.validaAte }
}

/**
 * @param clientIds restringe aos clientes (nulo = empresa toda)
 * @param historico disponibilidade do histórico de compras, quando quem chama já a tem
 */
export async function loadUnclosedQuotes(companyId: string, options: { now?: Date; clientIds?: readonly string[] | null; historico?: PurchaseHistoryAvailability } = {}): Promise<UnclosedQuotesData> {
    await dbConnect()
    const now = options.now ?? new Date()
    const historico = options.historico ?? (await purchaseHistoryAvailability(companyId))
    const result: UnclosedQuotesData = { porCliente: new Map(), compraIgnorada: !historico.disponivel }
    if (options.clientIds && options.clientIds.length === 0) return result
    const scope = options.clientIds ? { clientId: { $in: options.clientIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)) } } : {}

    const proposals = (await Proposal.find({ companyId, ...scope, ...deliveredSend })
        .select("quoteId validaAte substituidaEm envios.em envios.status")
        .lean()) as unknown as ProposalRow[]
    const proposalsByQuote = new Map<string, ProposalRow[]>()
    for (const proposal of proposals) proposalsByQuote.set(String(proposal.quoteId), [...(proposalsByQuote.get(String(proposal.quoteId)) ?? []), proposal])

    const quotes = (await Quote.find({ companyId, ...scope, status: "aberta", $or: [deliveredSend, { _id: { $in: [...proposalsByQuote.keys()].map((id) => new Types.ObjectId(id)) } }] })
        .select("leadId clientId total itens.productId itens.offerId envios.em envios.status envios.validaAte")
        .lean()) as unknown as QuoteRow[]
    if (!quotes.length) return result

    const [leads, offerEnd] = await Promise.all([
        Lead.find({ companyId, _id: { $in: [...new Set(quotes.map((quote) => String(quote.leadId)))].map((id) => new Types.ObjectId(id)) } })
            .select("_id etapa ultimaMovimentacaoEm motivoPerda")
            .lean() as unknown as Promise<LeadRow[]>,
        loadOfferEnds(companyId, quotes),
    ])
    const leadById = new Map(leads.map((lead) => [String(lead._id), lead]))

    const candidates: UnclosedQuote[] = []
    for (const quote of quotes) {
        const lead = leadById.get(String(quote.leadId))
        const sent = sentInfo(quote, proposalsByQuote.get(String(quote._id)) ?? [], offerEnd, now)
        if (!lead || !sent) continue
        const input: UnclosedQuoteInput = {
            quoteId: String(quote._id),
            leadId: String(quote.leadId),
            clientId: String(quote.clientId),
            total: quote.total ?? 0,
            productIds: [...new Set((quote.itens ?? []).map((item) => (item.productId ? String(item.productId) : null)).filter((id): id is string => Boolean(id)))],
            enviadaEm: sent.enviadaEm,
            validaAte: sent.validaAte,
            lead: { etapa: lead.etapa, ultimaMovimentacaoEm: lead.ultimaMovimentacaoEm, motivoPerda: lead.motivoPerda ?? null },
        }
        const classified = classifyQuote(input, now)
        if (classified) candidates.push(classified)
    }
    if (!candidates.length) return result

    const clientIds = [...new Set(candidates.map((quote) => quote.clientId))]
    const [accepted, purchaseMonths] = await Promise.all([
        Quote.find({ companyId, status: "aceita", aceitaEm: { $ne: null }, clientId: { $in: clientIds.map((id) => new Types.ObjectId(id)) } })
            .select("clientId aceitaEm")
            .lean() as unknown as Promise<Array<{ clientId: Types.ObjectId; aceitaEm: Date }>>,
        historico.disponivel ? lastPurchaseMonths({ companyId, context: historico.context, clientIds }) : Promise.resolve(new Map<string, string>()),
    ])
    const lastAccepted = new Map<string, Date>()
    for (const row of accepted) {
        const current = lastAccepted.get(String(row.clientId))
        if (!current || new Date(row.aceitaEm).getTime() > current.getTime()) lastAccepted.set(String(row.clientId), new Date(row.aceitaEm))
    }

    for (const quote of candidates) {
        if (clientExits(quote.enviadaEm, { aceitaEm: lastAccepted.get(quote.clientId) ?? null, ultimaCompraMes: purchaseMonths.get(quote.clientId) ?? null })) continue
        result.porCliente.set(quote.clientId, [...(result.porCliente.get(quote.clientId) ?? []), quote])
    }
    return result
}

/** A empresa já enviou alguma cotação (direta ou em proposta)? Sem isso o público pronto nem aparece. */
export async function companyHasSentQuote(companyId: string): Promise<boolean> {
    await dbConnect()
    const [quote, proposal] = await Promise.all([Quote.exists({ companyId, ...deliveredSend }), Proposal.exists({ companyId, ...deliveredSend })])
    return Boolean(quote || proposal)
}
