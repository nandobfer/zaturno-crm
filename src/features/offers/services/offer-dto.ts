import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Campaign } from "@/lib/db/models/Campaign"
import type { IOffer, IOfferItem } from "@/lib/db/models/Offer"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { productImageUrl } from "@/features/products/services/product-image"
import { brasiliaDay, finalPrice, OFFER_LOCKING_CAMPAIGN_STATUSES, offerSituation } from "../constants"
import type { OfferCampaignRef, OfferDto, OfferItemDto } from "../types"
import { ALL_UFS, basePrice, basePriceTimeline, conditionTimelines } from "@/features/products/pricing"
import { itemLines, lineFor } from "../lines"

/**
 * Montagem dos DTOs de oferta: carrega de uma vez filiais, campanhas vinculadas e produtos dos
 * itens (com a URL da imagem) e calcula preço final, situação e as UFs da oferta.
 */

/** Filiais da empresa: nome e UF de cada uma e as UFs das ativas (oferta para "todas"). */
export interface BranchDirectory {
    names: Map<string, string>
    ufs: Map<string, string>
    activeUfs: string[]
}

export interface OfferLookups {
    branches: BranchDirectory
    campaigns: Map<string, OfferCampaignRef[]>
    products: Map<string, IProduct>
    images: Map<string, string | null>
}

const LOCKING = new Set<string>(OFFER_LOCKING_CAMPAIGN_STATUSES)

export const isLockedBy = (campaigns: OfferCampaignRef[]) => campaigns.some((campaign) => LOCKING.has(campaign.status))

export async function campaignsByOffer(companyId: string, offerIds: Types.ObjectId[]): Promise<Map<string, OfferCampaignRef[]>> {
    if (offerIds.length === 0) return new Map()
    const rows = await Campaign.find({ companyId, offerId: { $in: offerIds } })
        .select("_id codigo nome status offerId")
        .lean()
    const map = new Map<string, OfferCampaignRef[]>()
    for (const row of rows) {
        const key = String(row.offerId)
        map.set(key, [
            ...(map.get(key) ?? []),
            {
                id: String(row._id),
                codigo: row.codigo,
                nome: row.nome,
                status: row.status,
            },
        ])
    }
    return map
}

export async function branchDirectory(companyId: string): Promise<BranchDirectory> {
    const rows = await Branch.find({ companyId }).select("_id nome uf ativa").lean()
    return {
        names: new Map(rows.map((row) => [String(row._id), row.nome])),
        ufs: new Map(rows.map((row) => [String(row._id), row.uf])),
        activeUfs: [...new Set(rows.filter((row) => row.ativa !== false && row.uf).map((row) => row.uf))].sort(),
    }
}

/** UFs das filiais da oferta ("todas" = das filiais ativas); vazio = empresa sem filiais ("Todas as UFs"). */
export function offerUfList(filiais: IOffer["filiais"], branches: BranchDirectory): string[] {
    if (filiais === "todas") return branches.activeUfs
    return [...new Set((filiais ?? []).flatMap((id) => branches.ufs.get(String(id)) || []))].sort()
}

/** Nome de cada filial da empresa (id → nome). */
export async function branchNames(companyId: string): Promise<Map<string, string>> {
    const rows = await Branch.find({ companyId }).select("_id nome").lean()
    return new Map(rows.map((row) => [String(row._id), row.nome]))
}

export async function productsById(companyId: string, ids: Array<Types.ObjectId | string>): Promise<Map<string, IProduct>> {
    const unique = [...new Set(ids.map(String))].filter((id) => Types.ObjectId.isValid(id))
    if (unique.length === 0) return new Map()
    const rows = (await Product.find({
        companyId,
        _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    }).lean()) as IProduct[]
    return new Map(rows.map((row) => [String(row._id), row]))
}

export async function imageUrls(products: Iterable<IProduct>): Promise<Map<string, string | null>> {
    const list = [...products]
    const urls = await Promise.all(list.map((product) => productImageUrl(product.imagem?.key)))
    return new Map(list.map((product, index) => [String(product._id), urls[index] ?? null]))
}

export async function loadOfferLookups(companyId: string, offers: IOffer[]): Promise<OfferLookups> {
    const [branches, campaigns, products] = await Promise.all([
        branchDirectory(companyId),
        campaignsByOffer(
            companyId,
            offers.map((offer) => offer._id),
        ),
        productsById(
            companyId,
            offers.flatMap((offer) => (offer.itens ?? []).map((item) => item.productId)),
        ),
    ])
    return {
        branches,
        campaigns,
        products,
        images: await imageUrls(products.values()),
    }
}

export function itemToDto(item: IOfferItem, product: IProduct, imagemUrl: string | null): OfferItemDto {
    const linhas = itemLines(item)
    const precoCheio = basePrice(product.precos)
    // Preço de "Todas as UFs": a linha dela (ou a primeira, sem ela); linha sem desconto = preço cheio.
    const line = lineFor(linhas, ALL_UFS) ?? linhas[0]
    return {
        id: String(item._id),
        productId: String(product._id),
        sku: product.sku,
        nome: product.nome,
        unidade: product.unidade ?? "un",
        imagemUrl,
        produtoAtivo: product.ativo !== false,
        precoCheio,
        precosBase: basePriceTimeline(product.precos),
        precosCondicoes: conditionTimelines(product.precos),
        linhas,
        preco: line?.desconto ? finalPrice(precoCheio, line.desconto) : precoCheio,
    }
}

export function filiaisDto(offer: Pick<IOffer, "filiais">, branches: BranchDirectory): OfferDto["filiais"] {
    return offer.filiais === "todas"
        ? "todas"
        : (offer.filiais ?? []).map((id) => ({
              id: String(id),
              nome: branches.names.get(String(id)) ?? "Filial removida",
          }))
}

export function offerToDto(offer: IOffer, lookups: OfferLookups, now = new Date()): OfferDto {
    const campaigns = lookups.campaigns.get(String(offer._id)) ?? []
    const itens = (offer.itens ?? []).flatMap((item) => {
        const product = lookups.products.get(String(item.productId))
        return product ? [itemToDto(item, product, lookups.images.get(String(product._id)) ?? null)] : []
    })
    return {
        id: String(offer._id),
        codigo: offer.codigo,
        nome: offer.nome,
        descricao: offer.descricao ?? "",
        ativa: offer.ativa !== false,
        situacao: offerSituation({ ativa: offer.ativa !== false, vigencia: offer.vigencia }, now),
        vigencia: {
            inicio: new Date(offer.vigencia.inicio).toISOString(),
            fim: offer.vigencia.fim ? new Date(offer.vigencia.fim).toISOString() : null,
        },
        vigenciaDias: {
            inicio: brasiliaDay(offer.vigencia.inicio),
            fim: offer.vigencia.fim ? brasiliaDay(offer.vigencia.fim) : "",
            indeterminada: !offer.vigencia.fim,
        },
        filiais: filiaisDto(offer, lookups.branches),
        ufs: offerUfList(offer.filiais, lookups.branches),
        itens,
        campanhasVinculadas: campaigns,
        travada: isLockedBy(campaigns),
    }
}
