import { Types, type PipelineStage } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Product } from "@/lib/db/models/Product"
import { PurchaseHistory } from "@/lib/db/models/PurchaseHistory"
import { getEntitySource, type SourceRef } from "@/features/data-sources/services/data-source-service"
import { windowStart } from "../utils/months"

/**
 * Leitura do histórico de compras (issue #125): a mesma para o filtro "Compra de produtos" e para a
 * Demanda prevista. Vale só o que é da fonte DONA atual. O produto do CRM é casado NA LEITURA: SKU
 * dos produtos pedidos contra a chave gravada (`chaves.sku`).
 */

export const PURCHASE_HISTORY_REASONS = {
    noSource: "Configure o histórico de compras em Fontes de dados.",
    empty: "O histórico de compras ainda não tem dados: sincronize ou importe em Fontes de dados.",
} as const

export interface PurchaseHistoryContext {
    source: SourceRef
}

/** `configurada`: a empresa escolheu uma fonte (não está em "Não usar"), mesmo ainda sem dados. */
export type PurchaseHistoryAvailability = { disponivel: true; context: PurchaseHistoryContext } | { disponivel: false; configurada: boolean; motivo: string }

/** Estado do histórico para as telas (filtro de compra e Demanda prevista). */
export function purchaseHistoryStatus(availability: PurchaseHistoryAvailability): { disponivel: boolean; configurada: boolean; motivo: string | null } {
    return availability.disponivel ? { disponivel: true, configurada: true, motivo: null } : { disponivel: false, configurada: availability.configurada, motivo: availability.motivo }
}

/** Fonte dona, ou o motivo da indisponibilidade ("Não usar" ou ainda sem dados). */
export async function purchaseHistoryAvailability(companyId: string): Promise<PurchaseHistoryAvailability> {
    await dbConnect()
    const source = await getEntitySource(companyId, "historicoCompras")
    if (!source) return { disponivel: false, configurada: false, motivo: PURCHASE_HISTORY_REASONS.noSource }
    if (!(await PurchaseHistory.exists({ companyId, fonteId: source.id }))) {
        return { disponivel: false, configurada: true, motivo: PURCHASE_HISTORY_REASONS.empty }
    }
    return { disponivel: true, context: { source } }
}

export interface PurchaseTotals {
    /** clientId → productId → quantidade (na unidade do produto). */
    porCliente: Map<string, Map<string, number>>
}

export interface PurchaseTotalsQuery {
    companyId: string
    context: PurchaseHistoryContext
    productIds: readonly string[]
    /** Filiais das compras; `null` = todas as filiais da empresa; `[]` = nenhuma (resultado vazio). */
    filialIds: readonly string[] | null
    /** Últimos N meses (o corrente + os N−1 anteriores). */
    meses: number
    now?: Date
}

interface ProductKey {
    id: string
    key: string
}

/** Chave (SKU) dos produtos pedidos; `null` = o catálogo inteiro da empresa. */
async function productKeys(companyId: string, productIds: readonly string[] | null): Promise<ProductKey[]> {
    const valid = productIds ? [...new Set(productIds)].filter((id) => Types.ObjectId.isValid(id)) : null
    if (valid && !valid.length) return []
    const filter = valid ? { companyId, _id: { $in: valid.map((id) => new Types.ObjectId(id)) } } : { companyId }
    const products = (await Product.find(filter).select("_id sku").lean()) as Array<{ _id: Types.ObjectId; sku: string }>
    return products.map((product) => ({ id: String(product._id), key: product.sku.trim().toUpperCase() }))
}

/** Total comprado por cliente e produto no período, nas filiais pedidas. Uma agregação, sem laço por cliente. */
export async function purchaseTotals({ companyId, context, productIds, filialIds, meses, now = new Date() }: PurchaseTotalsQuery): Promise<PurchaseTotals> {
    const totals: PurchaseTotals = { porCliente: new Map() }
    if (filialIds && filialIds.length === 0) return totals
    const products = await productKeys(companyId, productIds)
    if (!products.length) return totals
    const byKey = new Map<string, ProductKey[]>()
    for (const product of products) byKey.set(product.key, [...(byKey.get(product.key) ?? []), product])

    const match: Record<string, unknown> = {
        companyId: new Types.ObjectId(companyId),
        fonteId: new Types.ObjectId(context.source.id),
        mes: { $gte: windowStart(meses, now) },
        "chaves.sku": { $in: [...byKey.keys()] },
    }
    if (filialIds) match.filialId = { $in: filialIds.map((id) => new Types.ObjectId(id)) }
    const pipeline: PipelineStage[] = [{ $match: match }, { $group: { _id: { clientId: "$clientId", key: "$chaves.sku" }, quantidade: { $sum: "$quantidade" } } }]
    const rows = (await PurchaseHistory.aggregate(pipeline)) as Array<{ _id: { clientId: Types.ObjectId; key: string }; quantidade: number }>

    for (const row of rows) {
        for (const product of byKey.get(row._id.key) ?? []) {
            const clientId = String(row._id.clientId)
            const perProduct = totals.porCliente.get(clientId) ?? new Map<string, number>()
            perProduct.set(product.id, (perProduct.get(product.id) ?? 0) + row.quantidade)
            totals.porCliente.set(clientId, perProduct)
        }
    }
    return totals
}

/**
 * Clientes com ao menos uma compra (qualquer item) entre os meses `de` e `ate` (`AAAA-MM`, inclusive), nas
 * filiais pedidas — filtro "Comprou entre" do segmento (#197). O histórico é mensal: o mês conta inteiro.
 */
export async function clientsWhoPurchasedBetween({ companyId, context, filialIds, de, ate }: { companyId: string; context: PurchaseHistoryContext; filialIds: readonly string[] | null; de: string; ate: string }): Promise<Set<string>> {
    if (filialIds && filialIds.length === 0) return new Set()
    const match: Record<string, unknown> = {
        companyId: new Types.ObjectId(companyId),
        fonteId: new Types.ObjectId(context.source.id),
        mes: { $gte: de, $lte: ate },
        quantidade: { $gt: 0 },
    }
    if (filialIds) match.filialId = { $in: filialIds.map((id) => new Types.ObjectId(id)) }
    const ids = (await PurchaseHistory.distinct("clientId", match)) as Types.ObjectId[]
    return new Set(ids.map(String))
}

/**
 * Mês (`AAAA-MM`) da compra mais recente de cada cliente, em qualquer filial e item, na fonte ativa
 * (cotação não fechada: o cliente sai da visão quando comprou no mês do envio ou depois). Uma
 * agregação, sem laço por cliente; cliente sem compra não aparece.
 */
export async function lastPurchaseMonths({ companyId, context, clientIds }: { companyId: string; context: PurchaseHistoryContext; clientIds: readonly string[] }): Promise<Map<string, string>> {
    const months = new Map<string, string>()
    if (!clientIds.length) return months
    const rows = (await PurchaseHistory.aggregate([
        {
            $match: {
                companyId: new Types.ObjectId(companyId),
                fonteId: new Types.ObjectId(context.source.id),
                        clientId: { $in: clientIds.map((id) => new Types.ObjectId(id)) },
                quantidade: { $gt: 0 },
            },
        },
        { $group: { _id: "$clientId", mes: { $max: "$mes" } } },
    ])) as Array<{ _id: Types.ObjectId; mes: string }>
    for (const row of rows) months.set(String(row._id), row.mes)
    return months
}

export interface LastProductPurchase {
    productId: string
    /** Mês (`AAAA-MM`) da compra mais recente. */
    mes: string
    /** Dia da compra mais recente, quando a fonte informa; `null` sem o dado. */
    ultimaCompraEm: Date | null
}

/**
 * Filtro "Comprou o produto" da tela Carteiras: por cliente que comprou algum dos produtos nos últimos `meses`
 * (todas as filiais da empresa), a compra MAIS RECENTE entre eles. Ordena pelo mês primeiro (a data é opcional).
 * Uma agregação.
 */
export async function lastProductPurchases({ companyId, context, productIds, meses, now = new Date() }: { companyId: string; context: PurchaseHistoryContext; productIds: readonly string[]; meses: number; now?: Date }): Promise<Map<string, LastProductPurchase>> {
    const result = new Map<string, LastProductPurchase>()
    const products = await productKeys(companyId, productIds)
    if (!products.length) return result
    const byKey = new Map<string, string>()
    for (const product of products) if (!byKey.has(product.key)) byKey.set(product.key, product.id)
    const rows = (await PurchaseHistory.aggregate(
        [
            {
                $match: {
                    companyId: new Types.ObjectId(companyId),
                    fonteId: new Types.ObjectId(context.source.id),
                    mes: { $gte: windowStart(meses, now) },
                    "chaves.sku": { $in: [...byKey.keys()] },
                },
            },
            { $sort: { mes: -1, ultimaCompraEm: -1 } },
            { $group: { _id: "$clientId", key: { $first: "$chaves.sku" }, mes: { $first: "$mes" }, ultimaCompraEm: { $first: "$ultimaCompraEm" } } },
        ],
        { allowDiskUse: true },
    )) as Array<{ _id: Types.ObjectId; key: string; mes: string; ultimaCompraEm: Date | null }>
    for (const row of rows) {
        const productId = byKey.get(row.key)
        if (productId) result.set(String(row._id), { productId, mes: row.mes, ultimaCompraEm: row.ultimaCompraEm ? new Date(row.ultimaCompraEm) : null })
    }
    return result
}
