import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import type { IProduct } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { findScopedProduct } from "@/features/products/services/product-service"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { productImageUrl } from "@/features/products/services/product-image"
import { OFFERS_EVENT, offerSituation } from "../constants"
import { itemLines, storedLines, type OfferLine } from "../lines"
import type { ProductOfferCreateData } from "../schemas"
import type { OfferDto, ProductOfferDto } from "../types"
import { branchDirectory, campaignsByOffer, filiaisDto, isLockedBy, itemToDto, offerUfList } from "./offer-dto"
import { createOffer, findScopedOffer, offerScopeFilter } from "./offer-service"
import { assertNoOverlap, assertOfferInEditScope, assertOfferNotLocked, offerUfs, validateOfferItems } from "./offer-rules"
import { periodFromDates } from "../pricing"

/**
 * Ofertas vistas pela tela do PRODUTO (aba "Ofertas"): cada oferta mostra só o item deste produto
 * (preço e desconto dele) e quantos outros produtos ela tem. Daqui dá para criar uma oferta já com
 * o produto, incluí-lo numa oferta existente, mudar o desconto DELE e tirá-lo da oferta — o
 * cabeçalho e os outros itens só mudam na tela de ofertas. Mesmas regras (`offer-rules.ts`).
 */

export async function listProductOffers(ctx: CompanyContext, productId: string): Promise<ProductOfferDto[]> {
    const product = await findScopedProduct(ctx, productId)
    const rows = (await Offer.find({
        ...(await offerScopeFilter(ctx)),
        "itens.productId": product._id,
    })
        .sort({ "vigencia.fim": -1 })
        .lean()) as IOffer[]
    const [branches, campaigns, imagemUrl] = await Promise.all([
        branchDirectory(ctx.companyId),
        campaignsByOffer(
            ctx.companyId,
            rows.map((row) => row._id),
        ),
        productImageUrl(product.imagem?.key),
    ])
    const order = { vigente: 0, agendada: 1, inativa: 2, encerrada: 3 } as const
    return rows
        .map((offer): ProductOfferDto => {
            const item = offer.itens.find((candidate) => String(candidate.productId) === String(product._id))!
            return {
                id: String(offer._id),
                codigo: offer.codigo,
                nome: offer.nome,
                ativa: offer.ativa !== false,
                situacao: offerSituation({
                    ativa: offer.ativa !== false,
                    vigencia: offer.vigencia,
                }),
                vigencia: {
                    inicio: new Date(offer.vigencia.inicio).toISOString(),
                    fim: offer.vigencia.fim ? new Date(offer.vigencia.fim).toISOString() : null,
                },
                filiais: filiaisDto(offer, branches),
                ufs: offerUfList(offer.filiais, branches),
                travada: isLockedBy(campaigns.get(String(offer._id)) ?? []),
                item: itemToDto(item, product, imagemUrl),
                outrosProdutos: offer.itens.length - 1,
            }
        })
        .sort((a, b) => order[a.situacao] - order[b.situacao])
}

/** "Nova oferta" na tela do produto: cabeçalho + as linhas de preço deste produto. */
export async function createOfferForProduct(ctx: CompanyContext, productId: string, input: ProductOfferCreateData): Promise<OfferDto> {
    const product = await findScopedProduct(ctx, productId)
    const { linhas, ...header } = input
    return createOffer(ctx, {
        ...header,
        itens: [{ productId: String(product._id), linhas }],
    })
}

async function loadEditable(ctx: CompanyContext, productId: string, offerId: string): Promise<{ product: IProduct; offer: IOffer }> {
    await dbConnect()
    const [product, offer] = await Promise.all([findScopedProduct(ctx, productId), findScopedOffer(ctx, offerId)])
    await assertOfferInEditScope(ctx, offer.filiais)
    await assertOfferNotLocked(ctx.companyId, offer._id)
    return { product, offer }
}

async function saveItems(ctx: CompanyContext, offer: IOffer, itens: IOffer["itens"], audit: { antes: Record<string, unknown>; depois: Record<string, unknown> }) {
    await Offer.updateOne({ _id: offer._id, companyId: ctx.companyId }, { $set: { itens }, _auditContext: createAuditContext(ctx.auth.authId) })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Oferta",
        entidadeId: String(offer._id),
        acao: "ATUALIZAR",
        ...audit,
    })
    await publishCatalogEvent(ctx.companyId, OFFERS_EVENT, { offerId: String(offer._id) }, offer.filiais)
}

/** Inclui o produto numa oferta existente (ainda não encerrada) com as linhas de preço informadas. */
export async function addProductToOffer(ctx: CompanyContext, productId: string, offerId: string, linhas: OfferLine[]): Promise<void> {
    const { product, offer } = await loadEditable(ctx, productId, offerId)
    if (offer.itens.some((item) => String(item.productId) === String(product._id))) throw new DomainError(409, "O produto já está nesta oferta", "PRODUCT_ALREADY_IN_OFFER")
    if (offer.vigencia.fim && new Date(offer.vigencia.fim).getTime() < Date.now()) throw new DomainError(409, "A oferta já foi encerrada: escolha uma oferta vigente ou agendada", "OFFER_ENDED")
    await validateOfferItems(ctx.companyId, [{ productId: String(product._id), linhas }], { requireActive: new Set([String(product._id)]), ufs: await offerUfs(ctx.companyId, offer.filiais), periodo: periodFromDates(offer.vigencia) })
    await assertNoOverlap(ctx.companyId, {
        id: offer._id,
        ativa: offer.ativa,
        inicio: offer.vigencia.inicio,
        fim: offer.vigencia.fim,
        filiais: offer.filiais,
        productIds: [product._id],
    })
    const itens = [...offer.itens, { _id: new Types.ObjectId(), productId: product._id, ...storedLines(linhas) }]
    await saveItems(ctx, offer, itens, {
        antes: { produto: null },
        depois: { produto: product.sku, linhas: storedLines(linhas).linhas },
    })
}

/** Muda só as linhas de preço DESTE produto na oferta. */
export async function updateProductDiscount(ctx: CompanyContext, productId: string, offerId: string, linhas: OfferLine[]): Promise<void> {
    const { product, offer } = await loadEditable(ctx, productId, offerId)
    const current = offer.itens.find((item) => String(item.productId) === String(product._id))
    if (!current) throw new DomainError(404, "O produto não está nesta oferta")
    await validateOfferItems(ctx.companyId, [{ productId: String(product._id), linhas }], { requireActive: new Set(), ufs: await offerUfs(ctx.companyId, offer.filiais), periodo: periodFromDates(offer.vigencia) })
    const itens = offer.itens.map((item) => (item === current ? { ...item, ...storedLines(linhas) } : item))
    await saveItems(ctx, offer, itens, {
        antes: { produto: product.sku, linhas: itemLines(current) },
        depois: { produto: product.sku, linhas: storedLines(linhas).linhas },
    })
}

/** Tira o produto da oferta (a oferta continua com os demais produtos). */
export async function removeProductFromOffer(ctx: CompanyContext, productId: string, offerId: string): Promise<void> {
    const { product, offer } = await loadEditable(ctx, productId, offerId)
    const current = offer.itens.find((item) => String(item.productId) === String(product._id))
    if (!current) throw new DomainError(404, "O produto não está nesta oferta")
    const itens = offer.itens.filter((item) => item !== current)
    await saveItems(ctx, offer, itens, {
        antes: { produto: product.sku, linhas: itemLines(current) },
        depois: { produto: null },
    })
}
