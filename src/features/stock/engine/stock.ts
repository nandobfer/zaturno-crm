import { Types, type AnyBulkWriteOperation } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Product } from "@/lib/db/models/Product"
import { StockBalance } from "@/lib/db/models/StockBalance"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { externalStockSchema, type ExternalStockData } from "@/features/data-sources/schemas"
import { ignoreTracker, itemCode, type EntityApplyResult } from "@/features/data-sources/engine/result"
import { markSyncSuccess, type SourceRef } from "@/features/data-sources/services/data-source-service"
import { STOCK_EVENT } from "../constants"

/**
 * Motor do estoque (issue #116): o MESMO para a API de entrada e a planilha. Produto pelo SKU e
 * filial pelo código no CRM; produto ou filial que não existe é recusado com o motivo. Cada saldo
 * guarda `atualizadoEm` (a hora da gravação). Nos campos opcionais, `undefined` não mexe e `null` limpa.
 */

export const STOCK_REASONS = {
    invalid: "dados inválidos",
    product: "produto inexistente no CRM",
    branch: "filial inexistente ou inativa no CRM",
    repeated: "produto e filial repetidos no lote",
} as const

/** Campos opcionais do saldo: `undefined` = não mexe; `null` = limpa. */
export interface StockWrite {
    productId: string
    branchId: string
    disponivel: number
    reservado?: number | null
    emTransito?: number | null
    /** `AAAA-MM-DD`. */
    previsaoChegada?: string | null
    estoqueMinimo?: number | null
}

/** Dia `AAAA-MM-DD` guardado ao meio-dia UTC (o mesmo dia em qualquer fuso do Brasil). */
export function stockDay(day: string): Date {
    return new Date(`${day}T12:00:00.000Z`)
}

/** Mapas SKU → produto e código → filial ativa da empresa. */
export async function resolveStockRefs(companyId: string, skus: readonly string[], codigos: readonly string[]): Promise<{ products: Map<string, string>; branches: Map<string, string> }> {
    const [products, branches] = await Promise.all([
        skus.length ? (Product.find({ companyId, sku: { $in: [...new Set(skus)] } }).select("_id sku").lean() as Promise<Array<{ _id: Types.ObjectId; sku: string }>>) : Promise.resolve([]),
        codigos.length ? (Branch.find({ companyId, codigo: { $in: [...new Set(codigos)] }, ativa: true }).select("_id codigo").lean() as Promise<Array<{ _id: Types.ObjectId; codigo: string }>>) : Promise.resolve([]),
    ])
    return {
        products: new Map(products.map((item) => [item.sku, String(item._id)])),
        branches: new Map(branches.map((item) => [item.codigo, String(item._id)])),
    }
}

/** Quem gravou o saldo (`stock_balances.origem`). */
export type StockOrigin = "api" | "planilha"

/** Grava os saldos (upsert por produto e filial) e devolve quantos foram criados e atualizados. */
export async function upsertStock(companyId: string, writes: readonly StockWrite[], { actor, now, origem, fonteId }: { actor: string; now: Date; origem: StockOrigin; fonteId: string | null }): Promise<{ criados: number; atualizados: number }> {
    if (writes.length === 0) return { criados: 0, atualizados: 0 }
    const companyOid = new Types.ObjectId(companyId)
    const ops: AnyBulkWriteOperation[] = writes.map((write) => {
        const set: Record<string, unknown> = { disponivel: write.disponivel, atualizadoEm: now, origem, fonteId: fonteId ? new Types.ObjectId(fonteId) : null, updatedBy: actor, updatedAt: now }
        if (write.reservado !== undefined) set.reservado = write.reservado
        if (write.emTransito !== undefined) set.emTransito = write.emTransito
        if (write.previsaoChegada !== undefined) set.previsaoChegada = write.previsaoChegada ? stockDay(write.previsaoChegada) : null
        if (write.estoqueMinimo !== undefined) set.estoqueMinimo = write.estoqueMinimo
        const onInsert: Record<string, unknown> = { createdBy: actor, createdAt: now }
        for (const field of ["reservado", "emTransito", "previsaoChegada", "estoqueMinimo"] as const) if (!(field in set)) onInsert[field] = null
        return {
            updateOne: {
                filter: { companyId: companyOid, productId: new Types.ObjectId(write.productId), branchId: new Types.ObjectId(write.branchId) },
                update: { $set: set, $setOnInsert: onInsert },
                upsert: true,
            },
        }
    })
    const result = await StockBalance.bulkWrite(ops as never, { ordered: false })
    const criados = result.upsertedCount ?? 0
    return { criados, atualizados: writes.length - criados }
}

/** Depois de gravar: tempo real para as telas (payload mínimo). Nunca lança. */
export async function publishStockEvent(companyId: string, origem: StockOrigin): Promise<void> {
    await publishCatalogEvent(companyId, STOCK_EVENT, { origem }).catch(() => undefined)
}

export interface ApplyExternalStockInput {
    companyId: string
    source: SourceRef
    items: unknown[]
    now: Date
    token?: string
}

/** Saldos da fonte (API de entrada): valida cada item sozinho e grava. */
export async function applyExternalStock({ companyId, source, items, now, token }: ApplyExternalStockInput): Promise<EntityApplyResult> {
    const origem: StockOrigin = "api"
    const tracker = ignoreTracker()
    const result: EntityApplyResult = { companyId, recebidos: items.length, criados: 0, atualizados: 0, ignorados: tracker.ignorados, detalhes: tracker.detalhes }
    const valid: Array<{ data: ExternalStockData; indice: number }> = []
    items.forEach((raw, indice) => {
        const parsed = externalStockSchema.safeParse(raw)
        if (!parsed.success) return tracker.ignore(STOCK_REASONS.invalid, indice, itemCode(raw, "produto"))
        valid.push({ data: { ...parsed.data, produto: parsed.data.produto.toUpperCase(), filial: parsed.data.filial.toUpperCase() }, indice })
    })
    const refs = await resolveStockRefs(
        companyId,
        valid.map(({ data }) => data.produto),
        valid.map(({ data }) => data.filial),
    )
    const writes: StockWrite[] = []
    const seen = new Set<string>()
    for (const { data, indice } of valid) {
        const productId = refs.products.get(data.produto)
        if (!productId) {
            tracker.ignore(STOCK_REASONS.product, indice, data.produto)
            continue
        }
        const branchId = refs.branches.get(data.filial)
        if (!branchId) {
            tracker.ignore(STOCK_REASONS.branch, indice, data.produto)
            continue
        }
        const key = `${productId}|${branchId}`
        if (seen.has(key)) {
            tracker.ignore(STOCK_REASONS.repeated, indice, data.produto)
            continue
        }
        seen.add(key)
        writes.push({ productId, branchId, disponivel: data.disponivel, reservado: data.reservado, emTransito: data.emTransito, previsaoChegada: data.previsaoChegada, estoqueMinimo: data.estoqueMinimo })
    }
    result.detalhes.sort((a, b) => a.indice - b.indice)
    const { criados, atualizados } = await upsertStock(companyId, writes, { actor: SYSTEM_USER, now, origem, fonteId: source.id })
    result.criados = criados
    result.atualizados = atualizados
    await markSyncSuccess(source.id, "estoque", now)
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "SincronizacaoFonte",
        entidadeId: "estoque",
        acao: "IMPORTAR",
        depois: {
            recebidos: result.recebidos,
            criados,
            atualizados,
            ignorados: result.ignorados,
            fonte: source.nome,
            conector: source.conector,
            token,
        },
    })
    if (writes.length) await publishStockEvent(companyId, origem)
    loggerFor({ companyId }).info({ recebidos: result.recebidos, criados, atualizados, ignorados: result.detalhes.length, fonte: source.conector, entidade: "estoque" }, "[fontes] Dados gravados")
    return result
}
