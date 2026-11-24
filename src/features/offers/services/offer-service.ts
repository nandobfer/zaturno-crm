import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product } from "@/lib/db/models/Product"
import { Quote } from "@/lib/db/models/Quote"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { IMPOSSIBLE_FILTER } from "@/lib/permissions/scope-query"
import { loggerFor } from "@/lib/logger"
import { matchesSearch } from "@/lib/text/search"
import { findScopedClient } from "@/features/clients/services/client-access"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { brasiliaDayEnd, brasiliaDayStart, endsOnOrAfter, OFFERS_EVENT, type OfferSituation } from "../constants"
import type { OfferData, OfferListQuery } from "../schemas"
import type { OfferDto, OfferListResponse, QuotableOffersDto } from "../types"
import { campaignsByOffer, loadOfferLookups, offerToDto } from "./offer-dto"
import { assertNoOverlap, assertOfferInEditScope, assertOfferNotLocked, offerUfs, resolveOfferBranches, validateOfferItems } from "./offer-rules"
import { periodFromDates, priceInUf, todayBrasilia } from "../pricing"
import { finalPrice } from "../constants"
import { ALL_UFS } from "@/features/products/pricing"
import { isSellablePrice } from "@/features/products/price-rules"
import { itemLines, lineFor, storedLines } from "../lines"
import { resolveSaleBranch } from "@/features/funnel/services/sale-branch"

/**
 * Ofertas da empresa: cabeçalho (nome, vigência, ativa, filiais, texto de apresentação) e itens
 * (produto + desconto). Escopo `filial` na leitura (oferta "todas" é visível a todos). Regras de
 * gravação em `offer-rules.ts`. `quotableFilter` define as ofertas que dão preço a uma cotação.
 */

/** Filtro de escopo: `filiais: "todas"` ou interseção com as filiais do usuário. */
export async function offerScopeFilter(ctx: CompanyContext): Promise<Record<string, unknown>> {
    const scope = await ctx.scope("offers.view")
    if (!scope.allowed) return { companyId: ctx.companyId, ...IMPOSSIBLE_FILTER }
    const dim = scope.dimensions.filial
    if (!dim || dim.kind === "global") return { companyId: ctx.companyId }
    const ids = dim.values.filter((value): value is string => typeof value === "string").map((id) => new Types.ObjectId(id))
    return {
        companyId: ctx.companyId,
        $or: [{ filiais: "todas" }, { filiais: { $in: ids } }],
    }
}

/** Condição Mongo de cada situação (a situação não é gravada: vem de `ativa` + vigência). */
export function situationFilter(situation: OfferSituation, now: Date): Record<string, unknown> {
    switch (situation) {
        case "vigente":
            return { ativa: true, "vigencia.inicio": { $lte: now }, ...endsOnOrAfter(now) }
        case "agendada":
            return { ativa: true, "vigencia.inicio": { $gt: now } }
        case "encerrada":
            return { ativa: true, "vigencia.fim": { $ne: null, $lt: now } }
        case "inativa":
            return { ativa: false }
    }
}

const SITUATION_ORDER: Record<OfferSituation, number> = {
    vigente: 0,
    agendada: 1,
    inativa: 2,
    encerrada: 3,
}

export async function listOffers(ctx: CompanyContext, query: OfferListQuery, now = new Date()): Promise<OfferListResponse> {
    await dbConnect()
    const and: Record<string, unknown>[] = [await offerScopeFilter(ctx)]
    if (query.situacao?.length)
        and.push({
            $or: query.situacao.map((situation) => situationFilter(situation, now)),
        })
    if (query.produto) and.push({ "itens.productId": new Types.ObjectId(query.produto) })
    // Vigência que INTERSECTA o período escolhido.
    if (query.de) and.push(endsOnOrAfter(query.de))
    if (query.ate) and.push({ "vigencia.inicio": { $lte: query.ate } })

    const rows = (await Offer.find({ $and: and }).sort({ "vigencia.fim": 1, nome: 1 }).limit(500).lean()) as IOffer[]
    const lookups = await loadOfferLookups(ctx.companyId, rows)
    const items = rows
        .map((offer) => offerToDto(offer, lookups, now))
        .filter((offer) => matchesSearch(query.busca ?? "", offer.nome, offer.codigo, offer.descricao, ...offer.itens.flatMap((item) => [item.sku, item.nome])))
        .sort((a, b) => SITUATION_ORDER[a.situacao] - SITUATION_ORDER[b.situacao])
    return { items, total: items.length }
}

export async function findScopedOffer(ctx: CompanyContext, offerId: string): Promise<IOffer> {
    if (!Types.ObjectId.isValid(offerId)) throw new DomainError(404, "Oferta não encontrada")
    await dbConnect()
    const offer = (await Offer.findOne({
        ...(await offerScopeFilter(ctx)),
        _id: offerId,
    }).lean()) as IOffer | null
    if (!offer) throw new DomainError(404, "Oferta não encontrada")
    return offer
}

export async function getOffer(ctx: CompanyContext, offerId: string): Promise<OfferDto> {
    const offer = await findScopedOffer(ctx, offerId)
    return offerToDto(offer, await loadOfferLookups(ctx.companyId, [offer]))
}

/** Próximo código `OF-0001` da empresa (o cadastro não informa código). */
export async function nextOfferCode(companyId: string): Promise<string> {
    const last = await Offer.findOne({ companyId, codigo: /^OF-\d+$/ })
        .sort({ codigo: -1 })
        .select("codigo")
        .lean()
    const number = last ? Number(last.codigo.replace(/\D/g, "")) + 1 : 1
    return `OF-${String(number).padStart(4, "0")}`
}

function headerDocument(input: Omit<OfferData, "itens">, filiais: "todas" | Types.ObjectId[]) {
    return {
        nome: input.nome,
        descricao: input.descricao,
        ativa: input.ativa,
        vigencia: {
            inicio: brasiliaDayStart(input.vigencia.inicio),
            fim: input.vigencia.indeterminada || !input.vigencia.fim ? null : brasiliaDayEnd(input.vigencia.fim),
        },
        filiais,
    }
}

const auditSnapshot = (offer: Pick<IOffer, "nome" | "ativa" | "vigencia" | "filiais" | "itens">) => ({
    nome: offer.nome,
    ativa: offer.ativa,
    vigencia: offer.vigencia,
    filiais: offer.filiais === "todas" ? "todas" : offer.filiais.map(String),
    itens: offer.itens.map((item) => ({
        productId: String(item.productId),
        linhas: itemLines(item),
    })),
})

async function afterOfferMutation(ctx: CompanyContext, offer: Pick<IOffer, "_id" | "filiais">, acao: string) {
    await publishCatalogEvent(ctx.companyId, OFFERS_EVENT, { offerId: String(offer._id) }, offer.filiais)
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ offerId: String(offer._id), acao }, "[offers] Oferta alterada")
}

/** Cria a oferta (tela de ofertas ou "Nova oferta" da tela do produto). */
export async function createOffer(ctx: CompanyContext, input: OfferData): Promise<OfferDto> {
    await dbConnect()
    const filiais = await resolveOfferBranches(ctx, input.filiais)
    const header = headerDocument(input, filiais)
    await validateOfferItems(ctx.companyId, input.itens, {
        requireActive: new Set(input.itens.map((item) => item.productId)),
        ufs: await offerUfs(ctx.companyId, filiais),
        periodo: periodFromDates(header.vigencia),
    })
    await assertNoOverlap(ctx.companyId, {
        ativa: header.ativa,
        inicio: header.vigencia.inicio,
        fim: header.vigencia.fim,
        filiais,
        productIds: input.itens.map((item) => item.productId),
    })
    const itens = input.itens.map((item) => ({
        _id: new Types.ObjectId(),
        productId: new Types.ObjectId(item.productId),
        ...storedLines(item.linhas),
    }))

    for (let attempt = 0; attempt < 3; attempt += 1) {
        const offer = new Offer({
            ...header,
            itens,
            companyId: ctx.companyId,
            codigo: await nextOfferCode(ctx.companyId),
        })
        offer.set("_auditContext", createAuditContext(ctx.auth.authId))
        try {
            await offer.save()
        } catch (error) {
            if ((error as { code?: number }).code === 11000) continue
            throw error
        }
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Oferta",
            entidadeId: String(offer._id),
            acao: "CRIAR",
            depois: { codigo: offer.codigo, ...auditSnapshot(offer) },
        })
        await afterOfferMutation(ctx, offer, "CRIAR")
        return getOffer(ctx, String(offer._id))
    }
    throw new DomainError(409, "Não foi possível gerar o código da oferta. Tente novamente.", "CODE_CONFLICT")
}

/** Grava cabeçalho e itens (tela de ofertas). Oferta divulgada por campanha não muda. */
export async function updateOffer(ctx: CompanyContext, offerId: string, input: OfferData): Promise<OfferDto> {
    const current = await findScopedOffer(ctx, offerId)
    await assertOfferInEditScope(ctx, current.filiais)
    await assertOfferNotLocked(ctx.companyId, current._id)
    const filiais = await resolveOfferBranches(ctx, input.filiais)
    const header = headerDocument(input, filiais)
    // Produto inativo que já estava na oferta pode ficar (aparece com aviso); só os novos precisam estar ativos.
    const previous = new Map(current.itens.map((item) => [String(item.productId), item]))
    await validateOfferItems(ctx.companyId, input.itens, {
        requireActive: new Set(input.itens.filter((item) => !previous.has(item.productId)).map((item) => item.productId)),
        ufs: await offerUfs(ctx.companyId, filiais),
        periodo: periodFromDates(header.vigencia),
    })
    await assertNoOverlap(ctx.companyId, {
        id: current._id,
        ativa: header.ativa,
        inicio: header.vigencia.inicio,
        fim: header.vigencia.fim,
        filiais,
        productIds: input.itens.map((item) => item.productId),
    })
    // Item que continua mantém o `_id` (cotações referenciam `offerItemId`).
    const itens = input.itens.map((item) => ({
        _id: previous.get(item.productId)?._id ?? new Types.ObjectId(),
        productId: new Types.ObjectId(item.productId),
        ...storedLines(item.linhas),
    }))

    const updated = (await Offer.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId },
        {
            $set: { ...header, itens },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
        { returnDocument: "after" },
    ).lean()) as IOffer
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Oferta",
        entidadeId: offerId,
        acao: "ATUALIZAR",
        antes: auditSnapshot(current),
        depois: auditSnapshot(updated),
    })
    await afterOfferMutation(ctx, updated, "ATUALIZAR")
    return getOffer(ctx, offerId)
}

/** Interruptor ativa/inativa: desativar é sempre possível; ativar respeita a sobreposição. */
export async function setOfferActive(ctx: CompanyContext, offerId: string, ativa: boolean): Promise<OfferDto> {
    const current = await findScopedOffer(ctx, offerId)
    await assertOfferInEditScope(ctx, current.filiais)
    if (current.ativa === ativa) return getOffer(ctx, offerId)
    if (ativa) {
        await assertNoOverlap(ctx.companyId, {
            id: current._id,
            ativa,
            inicio: current.vigencia.inicio,
            fim: current.vigencia.fim,
            filiais: current.filiais,
            productIds: current.itens.map((item) => item.productId),
        })
    }
    const updated = (await Offer.findOneAndUpdate(
        { _id: current._id, companyId: ctx.companyId },
        { $set: { ativa }, _auditContext: createAuditContext(ctx.auth.authId) },
        { returnDocument: "after" },
    ).lean()) as IOffer
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Oferta",
        entidadeId: offerId,
        acao: "ATUALIZAR",
        antes: { ativa: current.ativa },
        depois: { ativa },
    })
    await afterOfferMutation(ctx, updated, ativa ? "ATIVAR" : "DESATIVAR")
    return getOffer(ctx, offerId)
}

/** Oferta com campanha vinculada (qualquer status) não é excluída — desative-a. */
export async function removeOffer(ctx: CompanyContext, offerId: string): Promise<void> {
    const current = await findScopedOffer(ctx, offerId)
    await assertOfferInEditScope(ctx, current.filiais)
    const campaigns = await campaignsByOffer(ctx.companyId, [current._id])
    if ((campaigns.get(String(current._id)) ?? []).length > 0) {
        throw new DomainError(409, "Oferta com campanha vinculada não pode ser excluída. Desative-a para tirá-la de uso.", "OFFER_IN_USE")
    }
    await Offer.deleteOne({ _id: current._id, companyId: ctx.companyId })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Oferta",
        entidadeId: offerId,
        acao: "EXCLUIR",
        antes: { codigo: current.codigo, ...auditSnapshot(current) },
    })
    await afterOfferMutation(ctx, current, "EXCLUIR")
}

/** Ofertas cotáveis para uma filial agora: ativa, vigente e da filial (ou "todas"). */
export function quotableFilter(companyId: string, filialId: string | null, now = new Date()): Record<string, unknown> {
    return {
        companyId,
        ativa: true,
        "vigencia.inicio": { $lte: now },
        $or: filialId ? [{ filiais: "todas" }, { filiais: new Types.ObjectId(filialId) }] : [{ filiais: "todas" }],
        // Vigência indeterminada (fim nulo) nunca termina.
        $and: [endsOnOrAfter(now)],
    }
}

/**
 * Ofertas cotáveis do cliente na filial da venda (padrão: a do cliente; outra só do escopo de quem
 * cota), só com os produtos ativos e com preço na UF dela; cada item vem com o preço cheio e o final
 * dessa UF. Preço cheio ou final de R$ 0,00 vale como brinde (ZC-35); sem preço na UF tira só aquele item.
 * Oferta sem item cotável some.
 */
export async function quotableOffers(ctx: CompanyContext, clientId: string, filialId?: string, quoteId?: string): Promise<QuotableOffersDto> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const quote = quoteId ? await Quote.findOne({ _id: quoteId, companyId: ctx.companyId, clientId: client._id }).select("filialVenda").lean() : null
    const branch = await resolveSaleBranch(ctx, client.filialId ? String(client.filialId) : null, filialId, quote?.filialVenda ? String(quote.filialVenda.filialId) : null)
    const uf = branch?.uf ?? ALL_UFS
    const today = todayBrasilia()
    const rows = (await Offer.find(quotableFilter(ctx.companyId, branch?.id ?? null))
        .sort({ nome: 1 })
        .lean()) as IOffer[]
    const lookups = await loadOfferLookups(ctx.companyId, rows)
    const ofertas = rows
        .map((offer) => offerToDto(offer, lookups))
        .map((offer) => ({
            ...offer,
            itens: offer.itens.flatMap((item) => {
                // A linha da UF da venda (ou a de Todas as UFs); sem ela o produto não está na oferta lá (#267).
                const line = lineFor(item.linhas, uf)
                const precoCheio = item.produtoAtivo && line ? priceInUf(item.precosBase, uf, today) : null
                if (!line || !isSellablePrice(precoCheio)) return []
                const preco = line.desconto ? finalPrice(precoCheio, line.desconto) : precoCheio
                return isSellablePrice(preco) ? [{ ...item, precoCheio, preco }] : []
            }),
        }))
        .filter((offer) => offer.itens.length > 0)
    return { filialVenda: branch, ofertas }
}

/** Há ao menos uma oferta cotável com produto ativo para a filial? */
export async function hasQuotableOffer(companyId: string, filialId: string | null): Promise<boolean> {
    const rows = (await Offer.find(quotableFilter(companyId, filialId)).select("itens.productId").lean()) as Array<Pick<IOffer, "itens">>
    const ids = [...new Set(rows.flatMap((row) => row.itens.map((item) => String(item.productId))))]
    if (ids.length === 0) return false
    return Boolean(
        await Product.exists({
            companyId,
            _id: { $in: ids.map((id) => new Types.ObjectId(id)) },
            ativo: true,
        }),
    )
}
