import { Types } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Product } from "@/lib/db/models/Product"
import { PurchaseHistory, type PurchaseOrigin } from "@/lib/db/models/PurchaseHistory"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { normalizeDocument } from "@/features/clients/utils/document"
import { PURCHASE_HISTORY_EVENT } from "@/features/data-sources/constants"
import { externalPurchaseSchema } from "@/features/data-sources/schemas"
import { ignoreTracker, itemCode, type EntityApplyResult } from "@/features/data-sources/engine/result"
import { markSyncSuccess, type SourceRef } from "@/features/data-sources/services/data-source-service"
import { currentMonth, purchaseDayDate, purchaseDayInMonth } from "../utils/months"

/**
 * Motor do histórico de compras (issue #125) para a planilha e a API de entrada: cliente pelo
 * documento, produto pelo SKU e filial pelo código no CRM (ativa). Grava o agregado MENSAL e reenviar
 * SUBSTITUI: na planilha, o mês inteiro de cada filial enviada (todos os clientes e produtos); na API
 * (lote de até 1.000 itens, decisão de 26/10/2026), o mês de cada CLIENTE naquela filial, para que um
 * mês grande possa ir em várias chamadas.
 */

export const PURCHASE_REASONS = {
    invalid: "dados inválidos",
    client: "cliente inexistente no CRM",
    product: "produto inexistente no CRM",
    branch: "filial inexistente ou inativa no CRM",
    future: "mês futuro",
    date: "data da última compra fora do mês ou futura",
    repeated: "cliente, produto, filial e mês repetidos no lote",
} as const

/** Linha pronta para gravar (planilha e API). */
export interface PurchaseWrite {
    clientId: string
    filialId: string
    /** SKU (maiúsculas). */
    sku: string
    mes: string
    quantidade: number
    /** Dia da compra mais recente no mês (meia-noite UTC), quando a fonte informa; ausente = `null`. */
    ultimaCompraEm?: Date | null
}

/** O que já está gravado numa chave (cliente, filial, SKU, mês). */
export interface StoredPurchase {
    quantidade: number
    ultimaCompraEm: Date | null
}

export const purchaseKey = (write: Pick<PurchaseWrite, "clientId" | "filialId" | "sku" | "mes">) => `${write.clientId}|${write.filialId}|${write.sku}|${write.mes}`

/** Mapas documento → cliente, SKU → produto e código → filial ativa da empresa. */
export async function resolvePurchaseRefs(
    companyId: string,
    documentos: readonly string[],
    skus: readonly string[],
    codigos: readonly string[],
): Promise<{ clients: Map<string, string>; products: Set<string>; branches: Map<string, string> }> {
    const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))]
    const [clients, products, branches] = await Promise.all([
        documentos.length ? (Client.find({ companyId, documento: { $in: unique(documentos) } }).select("_id documento").lean() as Promise<Array<{ _id: Types.ObjectId; documento: string }>>) : Promise.resolve([]),
        skus.length ? (Product.find({ companyId, sku: { $in: unique(skus) } }).select("sku").lean() as Promise<Array<{ sku: string }>>) : Promise.resolve([]),
        codigos.length ? (Branch.find({ companyId, codigo: { $in: unique(codigos) }, ativa: true }).select("_id codigo").lean() as Promise<Array<{ _id: Types.ObjectId; codigo: string }>>) : Promise.resolve([]),
    ])
    return {
        clients: new Map(clients.map((item) => [item.documento, String(item._id)])),
        products: new Set(products.map((item) => item.sku)),
        branches: new Map(branches.map((item) => [item.codigo, String(item._id)])),
    }
}

/** O que reenviar substitui: o mês da filial (planilha) ou o mês do cliente na filial (API). */
export type PurchaseReplaceScope = "filial" | "cliente"

/** Quantidade e data já gravadas no que o lote substitui, por chave (cliente, filial, SKU, mês): "nova" × "atualização". */
export async function storedPurchases(companyId: string, fonteId: string, writes: readonly PurchaseWrite[], escopo: PurchaseReplaceScope): Promise<Map<string, StoredPurchase>> {
    const pairs = replaceGroups(writes, escopo)
    if (pairs.length === 0) return new Map()
    const stored = (await PurchaseHistory.find({ companyId, fonteId, $or: pairs }).select("clientId filialId itemRef mes quantidade ultimaCompraEm").lean()) as Array<{
        clientId: Types.ObjectId
        filialId: Types.ObjectId
        itemRef: string
        mes: string
        quantidade: number
        ultimaCompraEm?: Date | null
    }>
    return new Map(
        stored.map((row) => [
            purchaseKey({ clientId: String(row.clientId), filialId: String(row.filialId), sku: row.itemRef, mes: row.mes }),
            { quantidade: row.quantidade, ultimaCompraEm: row.ultimaCompraEm ? new Date(row.ultimaCompraEm) : null },
        ]),
    )
}

function replaceGroups(writes: readonly PurchaseWrite[], escopo: PurchaseReplaceScope): Array<{ filialId: Types.ObjectId; mes: string; clientId?: Types.ObjectId }> {
    const groups = new Map<string, { filialId: Types.ObjectId; mes: string; clientId?: Types.ObjectId }>()
    for (const write of writes) {
        const key = escopo === "cliente" ? `${write.clientId}|${write.filialId}|${write.mes}` : `${write.filialId}|${write.mes}`
        groups.set(key, { filialId: new Types.ObjectId(write.filialId), mes: write.mes, ...(escopo === "cliente" ? { clientId: new Types.ObjectId(write.clientId) } : {}) })
    }
    return [...groups.values()]
}

const INSERT_CHUNK = 5000

/** Insere em lotes (planilhas grandes chegam a centenas de milhares de linhas). */
export async function insertPurchaseDocs(docs: readonly Record<string, unknown>[]): Promise<void> {
    for (let start = 0; start < docs.length; start += INSERT_CHUNK) {
        await PurchaseHistory.insertMany(docs.slice(start, start + INSERT_CHUNK), { ordered: false })
    }
}

/**
 * Substitui o que o lote cobre (mês da filial ou mês do cliente na filial, conforme o `escopo`): apaga o
 * que a fonte tinha gravado ali e grava as linhas novas. Devolve quantas linhas eram novas e quantas já
 * existiam, e quantos grupos foram substituídos.
 */
export async function replacePurchaseMonths(
    companyId: string,
    source: SourceRef,
    origem: PurchaseOrigin,
    writes: readonly PurchaseWrite[],
    now: Date,
    escopo: PurchaseReplaceScope,
): Promise<{ criados: number; atualizados: number; meses: number; removidos: number }> {
    if (writes.length === 0) return { criados: 0, atualizados: 0, meses: 0, removidos: 0 }
    const before = await storedPurchases(companyId, source.id, writes, escopo)
    const pairs = replaceGroups(writes, escopo)
    const companyOid = new Types.ObjectId(companyId)
    const fonteOid = new Types.ObjectId(source.id)
    await PurchaseHistory.deleteMany({ companyId: companyOid, fonteId: fonteOid, $or: pairs })
    await insertPurchaseDocs(
        writes.map((write) => ({
            companyId: companyOid,
            fonteId: fonteOid,
            origem,
            clientId: new Types.ObjectId(write.clientId),
            filialId: new Types.ObjectId(write.filialId),
            itemRef: write.sku,
            chaves: { sku: write.sku },
            mes: write.mes,
            quantidade: write.quantidade,
            ultimaCompraEm: write.ultimaCompraEm ?? null,
            gravadoEm: now,
        })),
    )
    const atualizados = writes.filter((write) => before.has(purchaseKey(write))).length
    // O que estava gravado no que foi substituído e não voltou no lote.
    return { criados: writes.length - atualizados, atualizados, meses: pairs.length, removidos: before.size - atualizados }
}

/** Depois de gravar: tempo real (payload mínimo). Nunca lança. */
export async function publishPurchaseHistoryEvent(companyId: string, origem: PurchaseOrigin): Promise<void> {
    await publishCompanyEvent({ companyId, filialId: null, event: PURCHASE_HISTORY_EVENT, payload: { origem } }).catch(() => undefined)
}

export interface ApplyExternalPurchasesInput {
    companyId: string
    source: SourceRef
    items: unknown[]
    now: Date
    token?: string
}

/** Lote da API de entrada: valida cada item sozinho, recusa com o motivo e substitui os meses enviados. */
export async function applyExternalPurchases({ companyId, source, items, now, token }: ApplyExternalPurchasesInput): Promise<EntityApplyResult> {
    const tracker = ignoreTracker()
    const result: EntityApplyResult = { companyId, recebidos: items.length, criados: 0, atualizados: 0, ignorados: tracker.ignorados, detalhes: tracker.detalhes }
    const parsed = items.map((raw, indice) => {
        const item = externalPurchaseSchema.safeParse(raw)
        if (!item.success) {
            tracker.ignore(PURCHASE_REASONS.invalid, indice, itemCode(raw, "produto"))
            return null
        }
        return { indice, documento: normalizeDocument(item.data.cliente), produto: item.data.produto.toUpperCase(), filial: item.data.filial.toUpperCase(), mes: item.data.mes, quantidade: item.data.quantidade, ultimaCompra: item.data.ultimaCompra }
    })
    const valid = parsed.filter((item): item is NonNullable<typeof item> => item !== null)
    const refs = await resolvePurchaseRefs(
        companyId,
        valid.map((item) => item.documento ?? ""),
        valid.map((item) => item.produto),
        valid.map((item) => item.filial),
    )
    const mesAtual = currentMonth(now)
    const writes: PurchaseWrite[] = []
    const seen = new Set<string>()
    for (const item of valid) {
        const clientId = item.documento ? refs.clients.get(item.documento) : undefined
        if (!clientId) {
            tracker.ignore(PURCHASE_REASONS.client, item.indice, item.produto)
            continue
        }
        if (!refs.products.has(item.produto)) {
            tracker.ignore(PURCHASE_REASONS.product, item.indice, item.produto)
            continue
        }
        const filialId = refs.branches.get(item.filial)
        if (!filialId) {
            tracker.ignore(PURCHASE_REASONS.branch, item.indice, item.produto)
            continue
        }
        if (item.mes > mesAtual) {
            tracker.ignore(PURCHASE_REASONS.future, item.indice, item.produto)
            continue
        }
        if (item.ultimaCompra && !purchaseDayInMonth(item.ultimaCompra, item.mes, now)) {
            tracker.ignore(PURCHASE_REASONS.date, item.indice, item.produto)
            continue
        }
        const write: PurchaseWrite = { clientId, filialId, sku: item.produto, mes: item.mes, quantidade: item.quantidade, ultimaCompraEm: item.ultimaCompra ? purchaseDayDate(item.ultimaCompra) : null }
        if (seen.has(purchaseKey(write))) {
            tracker.ignore(PURCHASE_REASONS.repeated, item.indice, item.produto)
            continue
        }
        seen.add(purchaseKey(write))
        writes.push(write)
    }
    result.detalhes.sort((a, b) => a.indice - b.indice)
    const { criados, atualizados, meses } = await replacePurchaseMonths(companyId, source, "api", writes, now, "cliente")
    result.criados = criados
    result.atualizados = atualizados
    await markSyncSuccess(source.id, "historicoCompras", now)
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "SincronizacaoFonte",
        entidadeId: "historicoCompras",
        acao: "IMPORTAR",
        depois: { recebidos: result.recebidos, criados, atualizados, mesesSubstituidos: meses, ignorados: result.ignorados, fonte: source.nome, conector: source.conector, token },
    })
    if (writes.length) await publishPurchaseHistoryEvent(companyId, "api")
    loggerFor({ companyId }).info({ recebidos: result.recebidos, criados, atualizados, meses, ignorados: result.detalhes.length, fonte: source.conector, entidade: "historicoCompras" }, "[fontes] Dados gravados")
    return result
}
