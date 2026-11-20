import type { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { activeProducts, bestQuotableOffers, quotePriceOf } from "@/features/funnel/services/quote-pricing"
import { ALL_UFS, conditionTotal, resolvePrice } from "@/features/products/pricing"
import { listPaymentConditions } from "@/features/products/services/payment-condition-service"
import type { CommercePort, PriceInfo, QuotePreviewItem } from "../engine/types"
import { agentStockAnswers } from "@/features/stock/services/stock-service"

/**
 * Preços e prévia da cotação do Agente Vendedor (SOMENTE servidor), com as MESMAS regras da cotação:
 * UF da filial do cliente (sem filial, "Todas as UFs"), a melhor oferta cotável dessa filial e o
 * preço cheio. Não grava nada — a cotação é criada e enviada depois do turno (`agent-quote-service`).
 */

const round2 = (value: number) => Math.round(value * 100) / 100

export interface SaleArea {
    filialId: string | null
    /** Nome da filial que vende (vazio sem filial). */
    filialNome: string
    uf: string
}

/** Filial e UF dos preços: a filial do cliente; sem cliente ou sem filial, "Todas as UFs". */
export async function saleAreaOf(companyId: string, clientId: Types.ObjectId | null): Promise<SaleArea> {
    if (!clientId) return { filialId: null, filialNome: "", uf: ALL_UFS }
    const client = await Client.findOne({ _id: clientId, companyId }).select("filialId").lean()
    if (!client?.filialId) return { filialId: null, filialNome: "", uf: ALL_UFS }
    const branch = await Branch.findOne({ _id: client.filialId, companyId }).select("uf nome").lean()
    return { filialId: String(client.filialId), filialNome: branch?.nome ?? "", uf: branch?.uf ?? ALL_UFS }
}

export function createCommercePort(companyId: string, clientId: Types.ObjectId | null): CommercePort {
    let area: Promise<SaleArea> | null = null
    const areaOnce = () => (area ??= saleAreaOf(companyId, clientId))
    const priced = async (ids: readonly string[]) => {
        const { filialId, uf } = await areaOnce()
        const products = await activeProducts(companyId, ids)
        const best = await bestQuotableOffers(companyId, filialId, products, uf)
        return { products, best, uf }
    }
    return {
        async prices(ids) {
            const [{ products, best, uf }, conditions] = await Promise.all([priced(ids), listPaymentConditions(companyId)])
            const others = conditions.filter((condition) => !condition.base && !condition.arquivado)
            const out: PriceInfo[] = []
            for (const id of ids) {
                const product = products.get(id)
                if (!product) continue
                const price = quotePriceOf(product, best, uf)
                const condicoes = others.flatMap((condition) => {
                    // Parcela da oferta que dá o preço (linha da UF, #267); sem ela, a da tabela da UF.
                    const valor = price?.oferta?.condicoes[condition.chave] ?? resolvePrice(product.precos, { uf, condicao: condition.chave })
                    if (valor === null) return []
                    const total = conditionTotal(valor, condition)
                    return [{ rotulo: condition.rotulo, parcelas: condition.parcelas, parcela: condition.valorInformado === "parcela" ? valor : round2(total / condition.parcelas), total }]
                })
                out.push({ productId: id, nome: product.nome, preco: price?.preco ?? null, precoCheio: price?.precoTabela ?? null, oferta: price?.oferta?.nome ?? null, condicoes: price ? condicoes : [] })
            }
            return out
        },
        async previewQuote(itens) {
            const { products, best, uf } = await priced(itens.map((item) => item.productId))
            const rows: QuotePreviewItem[] = []
            for (const item of itens) {
                const product = products.get(item.productId)
                if (!product) return { ok: false, motivo: "Produto fora do catálogo ativo." }
                const price = quotePriceOf(product, best, uf)
                if (!price) return { ok: false, motivo: `${product.nome} não tem preço cadastrado: a cotação não pode ser enviada.` }
                rows.push({ productId: item.productId, nome: product.nome, sku: product.sku, unidade: product.unidade ?? "un", ofertaId: price.oferta ? String(price.oferta.id) : null, quantidade: item.quantidade, precoUnitario: price.preco, precoTabela: price.precoTabela, subtotal: round2(price.preco * item.quantidade), oferta: price.oferta?.nome ?? null })
            }
            const total = round2(rows.reduce((sum, row) => sum + row.subtotal, 0))
            const economia = round2(rows.reduce((sum, row) => sum + (row.precoTabela - row.precoUnitario) * row.quantidade, 0))
            return { ok: true, itens: rows, total, economia }
        },
        // Estoque na filial do cliente (issue #116): só se há ou não; `null` sem fonte de estoque.
        async stock(ids) {
            const { filialId } = await areaOnce()
            return agentStockAnswers(companyId, filialId, ids)
        },
    }
}
