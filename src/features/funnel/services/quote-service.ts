import { consumeQuota, releaseQuota } from "@/features/company-plan/services/plan-limits"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { nextSequence } from "@/lib/db/models/Counter"
import type { IProduct } from "@/lib/db/models/Product"
import { Proposal } from "@/lib/db/models/Proposal"
import { Quote, type IQuote, type IQuoteItem } from "@/lib/db/models/Quote"
import { isAcceptedItem } from "../utils/quote-items"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { inTransaction } from "@/lib/db/transaction"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import type { ILead } from "@/lib/db/models/Lead"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { normalizeSearch } from "@/features/clients/utils/search"
import { productsById } from "@/features/offers/services/offer-dto"
import { productImageUrl } from "@/features/products/services/product-image"
import { ALL_UFS } from "@/features/products/pricing"
import type { QuoteStatus } from "../constants"
import { isOpenStage, labelOf } from "../board"
import { getFunnelBoard } from "./funnel-board-service"
import type { QuoteCatalogQuery, QuoteCreateInput, QuoteUpdateInput } from "../schemas"
import type { QuoteCatalogDto, QuoteDto } from "../types"
import { offerWindowOf, type OfferWindowItem } from "../utils/offer-window"
import { formatQuoteCode, quoteCodeSequence } from "../utils/quote-code"
import { findScopedLead, recordLeadEvent } from "./lead-access"
import { onFirstQuote } from "./lead-automation"
import { cancelOpenQuotes } from "./quote-lifecycle"
import { quoteOfferItems } from "./quote-offers"
import { activeProducts, bestQuotableOffers, quotePriceOf } from "./quote-pricing"
import { resolveSaleBranch, type SaleBranch } from "./sale-branch"
import { SALES_AGENT_NAME } from "@/features/sales-agent/constants"

/**
 * Cotações (RN-001 a RN-012): qualquer produto ATIVO do catálogo, com ou sem oferta, vários
 * por cotação. Os preços são os da UF da **filial da venda** (padrão: a do cliente): produto
 * em oferta cotável dessa filial entra pelo menor preço de oferta; sem oferta, pelo preço cheio da
 * UF. Esse preço de entrada é CONGELADO na inclusão (com a UF) e vira o PISO do item: o vendedor pode
 * negociar acima, nunca abaixo. Trocar a filial da venda recalcula todos os itens. Total e economia
 * calculados no servidor. A primeira cotação move o lead para a coluna da automação "Primeira cotação" do
 * quadro da empresa (de fábrica, Venda quente; caminho automático). Só leads em andamento recebem cotação.
 */

const CATALOG_LIMIT = 50
const round2 = (value: number) => Math.round(value * 100) / 100
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

const saleBranchDoc = (branch: SaleBranch | null) => (branch ? { filialId: new Types.ObjectId(branch.id), nome: branch.nome, uf: branch.uf } : null)

const ufText = (uf: string) => (uf === ALL_UFS ? "Todas as UFs" : uf)

const QUOTE_STATUS_TEXT: Record<QuoteStatus, string> = { aberta: "aberta", aceita: "aceita", cancelada: "cancelada" }

/** Piso do item: o preço de entrada congelado; itens antigos (sem piso) usam o próprio preço. */
export const floorOf = (item: Pick<IQuoteItem, "pisoPreco" | "precoUnitario">) => item.pisoPreco ?? item.precoUnitario

/** Economia com ofertas: (tabela − cotado) × quantidade, só nos itens em que a diferença é positiva. */
export function quoteSavings(itens: Pick<IQuoteItem, "precoTabela" | "precoUnitario" | "quantidade">[]): number {
    const total = itens.reduce((sum, item) => (item.precoTabela == null ? sum : sum + Math.max(0, item.precoTabela - item.precoUnitario) * item.quantidade), 0)
    return round2(total)
}

export const quoteTotal = (itens: Pick<IQuoteItem, "subtotal">[]) => round2(itens.reduce((sum, item) => sum + item.subtotal, 0))

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

/** `offers`: situação das ofertas dos itens agora (só para cotações abertas; ver `quoteOfferItems`). */
export function toQuoteDto(quote: IQuote, propostas = 0, offers: readonly OfferWindowItem[] = []): QuoteDto {
    const criadaEm = quote.createdAt ? new Date(quote.createdAt).toISOString() : new Date().toISOString()
    const offerOf = new Map(offers.map((item) => [item.itemId, item]))
    const window = offerWindowOf(offers)
    const envios = quote.envios ?? []
    const ultimoEnvio = envios[envios.length - 1]
    const alteradosEm = quote.itensAlteradosEm ?? quote.createdAt ?? null
    return {
        id: String(quote._id),
        leadId: String(quote.leadId),
        codigo: quote.codigo ?? null,
        montadaPeloAgente: quote.origem === "agente",
        status: quote.status,
        filialVenda: quote.filialVenda ? { id: String(quote.filialVenda.filialId), nome: quote.filialVenda.nome, uf: quote.filialVenda.uf } : null,
        itens: quote.itens.map((item) => ({
            id: String(item._id),
            productId: item.productId ? String(item.productId) : null,
            offerId: item.offerId ? String(item.offerId) : null,
            ofertaNome: item.ofertaNome ?? null,
            descricao: item.descricao,
            unidade: item.unidade ?? "un",
            quantidade: item.quantidade,
            precoTabela: item.precoTabela ?? null,
            pisoPreco: floorOf(item),
            precoUnitario: item.precoUnitario,
            subtotal: item.subtotal,
            uf: item.uf ?? null,
            ofertaFim: iso(offerOf.get(String(item._id))?.fim),
            ofertaEncerrada: Boolean(offerOf.get(String(item._id))?.encerrada),
            aceito: isAcceptedItem(item),
        })),
        total: quote.total,
        economia: quoteSavings(quote.itens.filter(isAcceptedItem)),
        criadaEm,
        itensAlteradosEm: quote.itensAlteradosEm ? new Date(quote.itensAlteradosEm).toISOString() : criadaEm,
        canceladaEm: quote.canceladaEm ? new Date(quote.canceladaEm).toISOString() : null,
        propostas,
        ofertaValidaAte: iso(window.proxima?.fim),
        ofertasEncerradas: window.encerradas.length,
        envios: envios.map((send) => ({
            id: String(send._id),
            contatoNome: send.contatoNome,
            telefone: send.telefone,
            tipo: send.tipo,
            status: send.status,
            conversationId: String(send.conversationId),
            em: new Date(send.em).toISOString(),
            userNome: send.userNome ?? null,
            prazoDias: send.prazoDias ?? null,
            validaAte: iso(send.validaAte),
            observacao: send.observacao ?? "",
            total: send.total,
            fileName: send.pdf.fileName,
        })),
        alteradaDepoisDoEnvio: Boolean(ultimoEnvio && alteradosEm && new Date(alteradosEm).getTime() > new Date(ultimoEnvio.em).getTime()),
    }
}

/** Lead Perdido: as cotações abertas ficam somente leitura até reabrir o lead (RN-052, MSG-056). */
export function assertQuoteWritable(lead: Pick<ILead, "etapa">) {
    if (lead.etapa === "perdido") throw new DomainError(409, "Lead perdido: reabra o lead para alterar, enviar ou gerar proposta desta cotação.", "LEAD_LOST_READ_ONLY")
}

/**
 * DTO de cotações com a situação das ofertas dos itens (só das abertas) e a contagem de propostas.
 * As ofertas são as da filial da venda da própria cotação; `filialId` vale só para cotações antigas.
 */
export async function quoteDtos(companyId: string, filialId: string | null, quotes: IQuote[], now = new Date()): Promise<QuoteDto[]> {
    const counts = await proposalCounts(companyId, quotes.map((quote) => quote._id))
    return Promise.all(
        quotes.map(async (quote) => {
            const branchId = quote.filialVenda ? String(quote.filialVenda.filialId) : filialId
            return toQuoteDto(quote, counts.get(String(quote._id)) ?? 0, quote.status === "aberta" ? await quoteOfferItems(companyId, branchId, quote, now) : [])
        }),
    )
}

export async function nextQuoteCode(companyId: string): Promise<string> {
    return formatQuoteCode(await nextSequence(quoteCodeSequence(companyId)))
}

interface NewItem {
    productId: string
    quantidade: number
    precoUnitario?: number
}


/** Preço negociado: sem valor, o piso; abaixo do piso, recusado com o piso indicado (MSG-004). */
function negotiatedPrice(descricao: string, piso: number, preco: number | undefined): number {
    if (preco === undefined) return piso
    const value = round2(preco)
    if (value + 0.001 < piso) throw new DomainError(422, `O preço mínimo de ${descricao} é ${brl(piso)}.`, "PRICE_BELOW_FLOOR")
    return value
}

/**
 * Congela itens NOVOS: produto ativo da empresa com preço na UF da filial da venda; preço de entrada
 * (melhor oferta cotável da filial ou preço cheio da UF) = piso. Guarda a UF e o preço de tabela.
 */
async function freezeNewItems(companyId: string, branch: SaleBranch | null, inputs: NewItem[]): Promise<IQuoteItem[]> {
    if (inputs.length === 0) return []
    const all = await productsById(companyId, inputs.map((item) => item.productId))
    const active = new Map<string, IProduct>()
    for (const input of inputs) {
        const product = all.get(input.productId)
        if (!product) throw new DomainError(422, "Produto não encontrado no catálogo da empresa.", "PRODUCT_NOT_FOUND")
        if (product.ativo === false) throw new DomainError(422, `${product.sku} · ${product.nome} está inativo no catálogo e não pode ser cotado.`, "PRODUCT_INACTIVE")
        active.set(input.productId, product)
    }
    const uf = branch?.uf ?? ALL_UFS
    const best = await bestQuotableOffers(companyId, branch?.id ?? null, active, uf)
    return inputs.map((input) => {
        const product = active.get(input.productId)!
        const price = quotePriceOf(product, best, uf)
        if (!price) throw new DomainError(422, `${product.sku} · ${product.nome} não tem preço em ${ufText(uf)} (filial da venda).`, "PRODUCT_WITHOUT_PRICE")
        const { preco: piso, oferta } = price
        const descricao = `${product.sku} · ${product.nome}`
        const preco = negotiatedPrice(descricao, piso, input.precoUnitario)
        return {
            _id: new Types.ObjectId(),
            productId: product._id,
            offerId: oferta?.id ?? null,
            offerItemId: oferta?.itemId ?? null,
            ofertaNome: oferta?.nome ?? null,
            descricao,
            unidade: product.unidade ?? "un",
            quantidade: input.quantidade,
            precoTabela: price.precoTabela,
            uf,
            pisoPreco: piso,
            precoUnitario: preco,
            subtotal: round2(preco * input.quantidade),
        }
    })
}

/** O mesmo produto não entra duas vezes: ajusta-se a quantidade da linha (MSG-003). */
function assertNoDuplicates(itens: Pick<IQuoteItem, "productId" | "descricao">[]) {
    const seen = new Set<string>()
    for (const item of itens) {
        if (!item.productId) continue
        const id = String(item.productId)
        if (seen.has(id)) throw new DomainError(422, `${item.descricao} já está na cotação. Ajuste a quantidade na linha existente.`, "PRODUCT_DUPLICATED")
        seen.add(id)
    }
}

export async function clientFilial(companyId: string, clientId: Types.ObjectId | null): Promise<string | null> {
    if (!clientId) throw new DomainError(409, "Vincule um cliente a este lead para criar cotações.", "LEAD_WITHOUT_CLIENT")
    const client = await Client.findOne({ _id: clientId, companyId }).select("filialId").lean()
    if (!client) throw new DomainError(404, "Cliente não encontrado")
    return client.filialId ? String(client.filialId) : null
}

/** Quantas propostas (todas as versões) cada cotação já gerou. */
async function proposalCounts(companyId: string, quoteIds: Types.ObjectId[]): Promise<Map<string, number>> {
    if (quoteIds.length === 0) return new Map()
    const rows = (await Proposal.aggregate([{ $match: { companyId: new Types.ObjectId(companyId), quoteId: { $in: quoteIds } } }, { $group: { _id: "$quoteId", n: { $sum: 1 } } }])) as Array<{ _id: Types.ObjectId; n: number }>
    return new Map(rows.map((row) => [String(row._id), row.n]))
}

export async function listQuotes(ctx: CompanyContext, leadId: string): Promise<QuoteDto[]> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    const quotes = (await Quote.find({ companyId: ctx.companyId, leadId: lead._id }).sort({ createdAt: -1 }).lean()) as IQuote[]
    const filialId = lead.clientId ? await clientFilial(ctx.companyId, lead.clientId) : null
    return quoteDtos(ctx.companyId, filialId, quotes)
}

/**
 * Catálogo para a cotação do lead, com os preços da UF da filial da venda (`filialVendaId`; padrão:
 * a do cliente): produtos ATIVOS com preço nessa UF (busca por nome ou SKU), com o preço com que
 * entrariam agora e a oferta aplicada. `oferta`: todos, só com oferta ou só sem oferta. Até 50.
 */
export async function listQuoteCatalog(ctx: CompanyContext, leadId: string, query: QuoteCatalogQuery): Promise<QuoteCatalogDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    const branch = await resolveSaleBranch(ctx, await clientFilial(ctx.companyId, lead.clientId), query.filialVendaId)
    const uf = branch?.uf ?? ALL_UFS
    const term = query.busca ? normalizeSearch(query.busca) : ""
    const products = [...(await activeProducts(ctx.companyId)).values()].filter((product) => !term || normalizeSearch(`${product.nome} ${product.sku}`).includes(term))
    const best = await bestQuotableOffers(ctx.companyId, branch?.id ?? null, new Map(products.map((product) => [String(product._id), product])), uf)
    const matched = products
        .map((product) => ({ product, price: quotePriceOf(product, best, uf) }))
        .filter((row): row is { product: IProduct; price: NonNullable<typeof row.price> } => row.price !== null)
        .filter(({ product }) => query.oferta === "todos" || (query.oferta === "com") === best.has(String(product._id)))
        .slice(0, CATALOG_LIMIT)
    const produtos = await Promise.all(
        matched.map(async ({ product, price }) => ({
            productId: String(product._id),
            sku: product.sku,
            nome: product.nome,
            unidade: product.unidade ?? "un",
            imagemUrl: await productImageUrl(product.imagem?.key),
            precoTabela: price.precoTabela,
            preco: price.preco,
            oferta: price.oferta ? { id: String(price.oferta.id), nome: price.oferta.nome, desconto: price.oferta.desconto } : null,
        })),
    )
    return { filialVenda: branch, produtos }
}

/**
 * `origem: "agente"`: cotação montada pelo Agente Vendedor na passagem — mesmas regras (preço de
 * entrada, piso, preço congelado), selo "Montada pelo agente", autoria "agente-vendedor" na
 * auditoria e sem usuário nos eventos do lead; também move o lead para Venda quente.
 */
export async function createQuote(ctx: CompanyContext, leadId: string, input: QuoteCreateInput, options: { origem?: "agente" } = {}): Promise<QuoteDto> {
    await dbConnect()
    const byAgent = options.origem === "agente"
    const eventUserId = byAgent ? null : ctx.auth.userId
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    if (!isOpenStage(lead.etapa)) {
        const board = await getFunnelBoard(ctx.companyId)
        throw new DomainError(409, `Este lead está em ${labelOf(board, lead.etapa)}. Cotações só podem ser criadas para leads em andamento.`, "LEAD_NOT_QUOTABLE")
    }
    const branch = await resolveSaleBranch(ctx, await clientFilial(ctx.companyId, lead.clientId), input.filialVendaId)
    const fresh = input.itens.map((item) => {
        if (!item.productId) throw new DomainError(422, "Escolha o produto de cada item", "PRODUCT_REQUIRED")
        return { productId: item.productId, quantidade: item.quantidade, precoUnitario: item.precoUnitario }
    })
    const itens = await freezeNewItems(ctx.companyId, branch, fresh)
    assertNoDuplicates(itens)
    const isFirst = !(await Quote.exists({ companyId: ctx.companyId, leadId: lead._id }))
    // Cotações por mês do plano (ZC-12): conta ao criar (inclusive as do Agente Vendedor); cancelar não devolve.
    const reservation = await consumeQuota(String(ctx.companyId), [{ feature: "cotacoes_mes", n: 1 }])
    const now = new Date()
    let quote: InstanceType<typeof Quote>
    let codigo: string
    try {
        codigo = await nextQuoteCode(ctx.companyId)
        // Cotação e histórico juntos: a primeira cotação nunca fica sem o fato que a registra (ZC-95).
        quote = await inTransaction(async (session) => {
            const doc = new Quote({ companyId: ctx.companyId, leadId: lead._id, clientId: lead.clientId, codigo, filialVenda: saleBranchDoc(branch), itens, total: quoteTotal(itens), status: "aberta", itensAlteradosEm: now, origem: byAgent ? "agente" : null })
            doc.set("_auditContext", createAuditContext(ctx.auth.authId))
            await doc.save({ session })
            await recordLeadEvent({ companyId: ctx.companyId, leadId: lead._id, tipo: "cotacao", de: null, para: String(doc._id), caminho: byAgent ? "automatico" : "card", userId: eventUserId, em: now }, session)
            return doc
        })
    } catch (error) {
        await releaseQuota(reservation)
        throw error
    }

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cotacao",
        entidadeId: String(quote._id),
        acao: "CRIAR",
        depois: { leadId, codigo, total: quote.total, itens: itens.length, filialVenda: branch?.nome ?? null, uf: branch?.uf ?? ALL_UFS, ...(byAgent ? { autor: SALES_AGENT_NAME, origem: "agente" } : {}) },
    })
    if (isFirst || byAgent) await onFirstQuote(ctx.companyId, lead, eventUserId)
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId } })
    const [dto] = await quoteDtos(ctx.companyId, branch?.id ?? null, [quote.toObject() as IQuote])
    return dto!
}

export async function findOpenQuote(ctx: CompanyContext, leadId: Types.ObjectId, quoteId: string): Promise<IQuote> {
    if (!Types.ObjectId.isValid(quoteId)) throw new DomainError(404, "Cotação não encontrada")
    const current = (await Quote.findOne({ _id: quoteId, companyId: ctx.companyId, leadId }).lean()) as IQuote | null
    if (!current) throw new DomainError(404, "Cotação não encontrada")
    if (current.status !== "aberta") throw new DomainError(409, `Esta cotação está ${QUOTE_STATUS_TEXT[current.status]} e não pode mais ser alterada.`, "QUOTE_CLOSED")
    return current
}

const sameItems = (a: IQuoteItem[], b: IQuoteItem[]) =>
    a.length === b.length && a.every((item, index) => String(item._id) === String(b[index]._id) && item.quantidade === b[index].quantidade && item.precoUnitario === b[index].precoUnitario)

/**
 * Altera uma cotação aberta: itens e/ou filial da venda. Item já cotado mantém produto, oferta,
 * tabela e piso congelados; mudam a quantidade e o preço negociado (nunca abaixo do piso). Trocar a
 * filial da venda recalcula TODOS os itens pela UF dela (exige os itens). Mudança real marca
 * `itensAlteradosEm` (as propostas geradas antes ficam "Desatualizadas").
 */
export async function updateQuote(ctx: CompanyContext, leadId: string, quoteId: string, input: QuoteUpdateInput): Promise<QuoteDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    assertQuoteWritable(lead)
    const current = await findOpenQuote(ctx, lead._id, quoteId)
    const clientFilialId = await clientFilial(ctx.companyId, lead.clientId)
    // Cotação antiga (sem filial da venda) vale pela filial do cliente.
    const currentBranchId = current.filialVenda ? String(current.filialVenda.filialId) : clientFilialId
    const branch = await resolveSaleBranch(ctx, clientFilialId, input.filialVendaId ?? currentBranchId ?? undefined, currentBranchId)
    const branchChanged = (branch?.id ?? null) !== currentBranchId
    if (branchChanged && !input.itens) throw new DomainError(422, "Envie os itens para recalcular a cotação na nova filial da venda", "QUOTE_ITEMS_REQUIRED")

    const $set: Record<string, unknown> = {}
    if (branchChanged || !current.filialVenda) $set.filialVenda = saleBranchDoc(branch)
    if (input.itens) {
        const existing = new Map(current.itens.map((item) => [String(item._id), item]))
        const kept: IQuoteItem[] = []
        const fresh: NewItem[] = []
        for (const item of input.itens) {
            const previous = item.id ? existing.get(item.id) : undefined
            if (previous && !branchChanged) {
                const preco = negotiatedPrice(previous.descricao, floorOf(previous), item.precoUnitario ?? previous.precoUnitario)
                kept.push({ ...previous, pisoPreco: floorOf(previous), quantidade: item.quantidade, precoUnitario: preco, subtotal: round2(preco * item.quantidade) })
            } else if (previous?.productId) fresh.push({ productId: String(previous.productId), quantidade: item.quantidade })
            else if (item.productId) fresh.push({ productId: item.productId, quantidade: item.quantidade, precoUnitario: item.precoUnitario })
            else throw new DomainError(422, "Item inexistente na cotação", "QUOTE_ITEM_NOT_FOUND")
        }
        const added = await freezeNewItems(ctx.companyId, branch, fresh)
        const itens = [...kept, ...added]
        assertNoDuplicates(itens)
        if (!branchChanged && sameItems(current.itens, itens)) return (await quoteDtos(ctx.companyId, currentBranchId, [current]))[0]!
        $set.itens = itens
        $set.total = quoteTotal(itens)
        $set.itensAlteradosEm = new Date()
    } else if (!branchChanged) return (await quoteDtos(ctx.companyId, currentBranchId, [current]))[0]!

    const updated = (await Quote.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId, status: "aberta" },
        { $set, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IQuote | null
    if (!updated) throw new DomainError(409, "A cotação foi alterada por outra pessoa. Atualize e tente novamente.", "STALE_QUOTE")
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cotacao",
        entidadeId: quoteId,
        acao: "ATUALIZAR",
        antes: { total: current.total, filialVenda: current.filialVenda?.nome ?? null, itens: current.itens.map((item) => ({ descricao: item.descricao, quantidade: item.quantidade, preco: item.precoUnitario })) },
        depois: { total: updated.total, filialVenda: updated.filialVenda?.nome ?? null, itens: updated.itens.map((item) => ({ descricao: item.descricao, quantidade: item.quantidade, preco: item.precoUnitario })) },
    })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId } })
    return (await quoteDtos(ctx.companyId, currentBranchId, [updated]))[0]!
}

/** Cancelamento manual (RN-012): a cotação aberta e as propostas ligadas a ela passam a Canceladas. */
export async function cancelQuote(ctx: CompanyContext, leadId: string, quoteId: string): Promise<{ propostas: number }> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    assertQuoteWritable(lead)
    const current = await findOpenQuote(ctx, lead._id, quoteId)
    const result = await cancelOpenQuotes(ctx, { leadId: lead._id, quoteIds: [current._id], origem: "manual" })
    await publishCompanyEvent({ companyId: ctx.companyId, filialId: lead.filialId ? String(lead.filialId) : null, event: "lead-updated", payload: { leadId } })
    return { propostas: result.propostas }
}
