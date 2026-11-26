import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { ClientPurchase } from "@/lib/db/models/ClientPurchase"
import { Offer } from "@/lib/db/models/Offer"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import { loggerFor } from "@/lib/logger"
import { isAcceptedItem } from "@/features/funnel/utils/quote-items"
import { ClassificadorSettings, type IClassificadorSettings } from "@/lib/db/models/ClassificadorSettings"
import { PURCHASE_HISTORY_MONTHS } from "../constants"
import { scheduleImportanceRecalc } from "@/features/client-importance/services/importance-service"
import { toLoaded } from "./settings-store"
import { averageFrequencyDays, windowStart } from "../engine/scoring"

/**
 * Compras guardadas no CRM pela CONVERSÃO (issue #45): converter o lead com a cotação aceita grava os
 * itens dela como compras (data da conversão); reabrir o lead convertido apaga essas compras. Em
 * seguida, a última e a primeira compra e a frequência média (12 e 24 meses) do cliente são
 * recalculadas — a situação de compra e os filtros da #5 passam a valer. Falha aqui nunca derruba o movimento.
 */

/** Recalcula, só com as compras guardadas, os fatos de compra do cliente. */
export async function recomputeClientPurchaseFacts(companyId: string, clientId: Types.ObjectId, now: Date = new Date()): Promise<void> {
    const [rows, settings] = await Promise.all([
        ClientPurchase.find({ companyId: new Types.ObjectId(companyId), clientId }).select("data").lean() as Promise<Array<{ data: Date }>>,
        ClassificadorSettings.findOne({ companyId: new Types.ObjectId(companyId) }).select("recompra").lean() as Promise<Partial<IClassificadorSettings> | null>,
    ])
    const minDays = toLoaded(settings).recompra.minimoCompras
    const dates = rows.map((row) => new Date(row.data))
    const ultima = dates.length ? new Date(Math.max(...dates.map((date) => date.getTime()))) : null
    const primeira = dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null
    await Client.updateOne(
        { _id: clientId, companyId: new Types.ObjectId(companyId) },
        {
            $set: {
                ultimaCompraEm: ultima,
                primeiraCompraEm: primeira,
                frequenciaCompra12mDias: averageFrequencyDays(dates, windowStart(now, 12), now, minDays),
                frequenciaCompra24mDias: averageFrequencyDays(dates, windowStart(now, 24), now, minDays),
            },
        },
    )
}

/** Produto de itens antigos (sem `productId`) pelo item da oferta. */
async function productOfItems(companyId: string, quote: IQuote): Promise<Map<string, Types.ObjectId | null>> {
    const offerIds = [...new Set(quote.itens.filter((item) => !item.productId && item.offerId).map((item) => String(item.offerId)))]
    const offers = offerIds.length ? ((await Offer.find({ companyId, _id: { $in: offerIds } }).select("itens").lean()) as Array<{ itens: Array<{ _id: Types.ObjectId; productId: Types.ObjectId }> }>) : []
    const byOfferItem = new Map(offers.flatMap((offer) => offer.itens.map((item) => [String(item._id), item.productId] as const)))
    return new Map(quote.itens.map((item) => [String(item._id), item.productId ?? (item.offerItemId ? (byOfferItem.get(String(item.offerItemId)) ?? null) : null)]))
}

/** Converter: grava os itens que o cliente levou (#122: sem as alternativas não aceitas) como compras dele (idempotente por item). */
export async function recordConversionPurchases(companyId: string, input: { leadId: Types.ObjectId; clientId: Types.ObjectId | null | undefined; quoteId: Types.ObjectId; at: Date }): Promise<void> {
    if (!input.clientId) return
    try {
        await dbConnect()
        const quote = (await Quote.findOne({ _id: input.quoteId, companyId }).lean()) as IQuote | null
        if (!quote) return
        const products = await productOfItems(companyId, quote)
        const ops = quote.itens.filter(isAcceptedItem).map((item) => ({
            updateOne: {
                filter: { companyId: new Types.ObjectId(companyId), origem: "crm", chave: `${String(quote._id)}:${String(item._id)}` },
                update: {
                    $set: {
                        clientId: input.clientId,
                        data: input.at,
                        nota: String(quote._id),
                        codigo: quote.codigo ?? null,
                        productId: products.get(String(item._id)) ?? null,
                        descricao: item.descricao,
                        quantidade: item.quantidade,
                        valor: item.subtotal,
                        leadId: input.leadId,
                        quoteId: quote._id,
                    },
                },
                upsert: true,
            },
        }))
        if (ops.length) await ClientPurchase.bulkWrite(ops as never, { ordered: false })
        await recomputeClientPurchaseFacts(companyId, input.clientId, input.at)
        // Importância do cliente (issue #87): o faturamento de 12 meses mudou.
        scheduleImportanceRecalc(companyId)
    } catch (error) {
        loggerFor({ companyId }).error({ err: error, leadId: String(input.leadId) }, "[classificador] Falha ao gravar as compras da conversão")
    }
}

/** Reabrir o lead convertido: apaga as compras gravadas pela conversão dele. */
export async function removeConversionPurchases(companyId: string, input: { leadId: Types.ObjectId; clientId: Types.ObjectId | null | undefined }): Promise<void> {
    if (!input.clientId) return
    try {
        await dbConnect()
        const removed = await ClientPurchase.deleteMany({ companyId: new Types.ObjectId(companyId), origem: "crm", leadId: input.leadId })
        if (removed.deletedCount) {
            await recomputeClientPurchaseFacts(companyId, input.clientId)
            scheduleImportanceRecalc(companyId)
        }
    } catch (error) {
        loggerFor({ companyId }).error({ err: error, leadId: String(input.leadId) }, "[classificador] Falha ao apagar as compras da conversão")
    }
}

/** Mudou o mínimo de compras da recompra: recalcula a frequência de todos os clientes com compra guardada. */
export async function recomputeAllPurchaseFacts(companyId: string): Promise<number> {
    await dbConnect()
    const clientIds = (await ClientPurchase.distinct("clientId", { companyId: new Types.ObjectId(companyId), origem: "crm" })) as Types.ObjectId[]
    for (const clientId of clientIds) await recomputeClientPurchaseFacts(companyId, clientId)
    return clientIds.length
}

/** Mantém só os últimos 24 meses do histórico guardado. */
export async function pruneOldPurchases(companyId: string, now: Date = new Date()): Promise<number> {
    const result = await ClientPurchase.deleteMany({ companyId: new Types.ObjectId(companyId), data: { $lt: windowStart(now, PURCHASE_HISTORY_MONTHS) } })
    return result.deletedCount ?? 0
}
