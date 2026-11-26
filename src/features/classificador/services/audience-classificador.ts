import { Types } from "mongoose"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { Offer } from "@/lib/db/models/Offer"
import type { IClient } from "@/lib/db/models/Client"
import { REPURCHASE_STATUSES, type IndicationReason, type RepurchaseStatus } from "../constants"
import { affinityMap, indicationReason } from "../engine/indication"
import { windowStart } from "../engine/scoring"
import type { ClassificadorClassDto } from "../types"
import { activeAffinityPairs } from "./affinity-service"
import { loadCatalogFamilies } from "./catalog"
import { loadClassificador } from "./settings-store"

/**
 * O Classificador no público da campanha (SOMENTE servidor): classe, nota e recompra de cada cliente e o
 * motivo de indicação sobre os produtos da campanha (oferta ou avulsos). Também resolve o filtro
 * "Comprou o produto nos últimos N meses" pelo histórico guardado.
 */

export interface CampaignProducts {
    modo: "oferta" | "produtos" | "nenhuma"
    offerId: string | null
    productIds: string[]
}

export interface AudienceClassificadorInfo {
    classeId: string | null
    nota: number | null
    recompra: RepurchaseStatus
    motivo: IndicationReason | null
}

export interface ClassificadorAudienceContext {
    classes: ClassificadorClassDto[]
    byClient: Map<string, AudienceClassificadorInfo>
    /** A campanha tem oferta/produtos (sem eles, o filtro de indicados não vale). */
    temProdutos: boolean
    semHistoricoProdutos: boolean
    afinsAtivos: boolean
}

/** Produtos da campanha: os itens da oferta ou os produtos avulsos. */
export async function campaignProductIds(companyId: string, products: CampaignProducts | null | undefined): Promise<string[]> {
    if (!products || products.modo === "nenhuma") return []
    if (products.modo === "produtos") return [...new Set(products.productIds)]
    if (!products.offerId || !Types.ObjectId.isValid(products.offerId)) return []
    const offer = (await Offer.findOne({ _id: products.offerId, companyId }).select("itens.productId").lean()) as { itens?: Array<{ productId: Types.ObjectId }> } | null
    return [...new Set((offer?.itens ?? []).map((item) => String(item.productId)))]
}

type ClientRow = Pick<IClient, "_id" | "classificador">

export async function loadClassificadorAudience(companyId: string, clients: readonly ClientRow[], products: CampaignProducts | null | undefined): Promise<ClassificadorAudienceContext | null> {
    const settings = await loadClassificador(companyId)
    if (!settings.ativo) return null
    const known = new Set(settings.classes.map((item) => item.id))
    const byClient = new Map<string, AudienceClassificadorInfo>()
    for (const client of clients) {
        const stored = client.classificador
        const classeId = stored?.classeId && known.has(String(stored.classeId)) ? String(stored.classeId) : null
        byClient.set(String(client._id), {
            classeId,
            nota: classeId ? (stored?.nota ?? null) : null,
            recompra: REPURCHASE_STATUSES.includes(stored?.recompra as RepurchaseStatus) ? (stored!.recompra as RepurchaseStatus) : "sem_ciclo",
            motivo: null,
        })
    }
    const catalog = await loadCatalogFamilies(companyId)
    const pairs = await activeAffinityPairs(companyId, catalog.active)
    const ids = (await campaignProductIds(companyId, products)).filter((id) => catalog.names.has(id))
    const base = { classes: settings.classes, byClient, temProdutos: ids.length > 0, afinsAtivos: pairs.length > 0 }
    if (!ids.length) return { ...base, semHistoricoProdutos: false }

    const produtos = ids.map((id) => ({ id, familia: catalog.familyOf(id) }))
    const families = new Set(produtos.flatMap((product) => (product.familia ? [product.familia] : [])))
    const afins = affinityMap(pairs)
    // Só os produtos que podem indicar: os da campanha, os da mesma família e os afins deles.
    const relevant = new Set<string>(ids)
    for (const [productId] of catalog.names) if (families.has(catalog.familyOf(productId) ?? "")) relevant.add(productId)
    for (const id of ids) for (const partner of afins.get(id) ?? []) relevant.add(partner)
    // Todo o histórico guardado em `client_purchases`.
    const bought = await storedProductsByClient(companyId, [...relevant])
    const campaignSet = new Set(ids)
    const semHistoricoProdutos = ![...bought.values()].some((set) => [...set].some((id) => campaignSet.has(id)))
    const context = { produtos, afins, familyOf: catalog.familyOf }
    for (const [clientId, info] of byClient) {
        const products = bought.get(clientId)
        if (products) info.motivo = indicationReason({ produtos: products, recompra: info.recompra }, context)
    }
    return { ...base, semHistoricoProdutos }
}

async function storedProductsByClient(companyId: string, productIds: readonly string[]): Promise<Map<string, Set<string>>> {
    const rows = (await ClientPurchase.find({ companyId: new Types.ObjectId(companyId), productId: { $in: productIds.map((id) => new Types.ObjectId(id)) } })
        .select("clientId productId")
        .lean()) as Array<{ clientId: Types.ObjectId; productId: Types.ObjectId }>
    const bought = new Map<string, Set<string>>()
    for (const row of rows) bought.set(String(row.clientId), (bought.get(String(row.clientId)) ?? new Set()).add(String(row.productId)))
    return bought
}

/** Clientes que compraram algum dos produtos nos últimos N meses, pelas compras guardadas. */
export async function clientsWhoBought(companyId: string, filter: { productIds: readonly string[]; meses: number }, now: Date = new Date()): Promise<Set<string>> {
    const ids = filter.productIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
    if (!ids.length) return new Set()
    const clientIds = (await ClientPurchase.distinct("clientId", { companyId: new Types.ObjectId(companyId), productId: { $in: ids }, data: { $gte: windowStart(now, filter.meses) } })) as Types.ObjectId[]
    return new Set(clientIds.map(String))
}
