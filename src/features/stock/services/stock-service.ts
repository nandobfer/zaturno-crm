import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { StockBalance, type IStockBalance } from "@/lib/db/models/StockBalance"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { matchesSearch } from "@/lib/text/search"
import { getEntitySource } from "@/features/data-sources/services/data-source-service"
import type { AgentStockAnswer } from "../constants"
import type { StockListQuery, StockLookupQuery } from "../schemas"
import type { AgentStockItem, BranchStockDto, ProductStockRow, StockBranchRef, StockCell, StockLookupDto, StockMatrixDto, StockSettingsDto } from "../types"
import { emptyStockCell, stockStatus } from "../utils/stock-status"
import { availableInBranches, branchStockWarning, hasStockInBranches, type BranchStockWarning } from "../utils/branch-warning"

/**
 * Leitura do estoque (issue #116). Sempre pela empresa (`companyId`) e só com fonte de estoque: sem
 * fonte, a empresa não usa estoque e tudo volta `ativo: false`, vazio. Sem escopo de filial: quem vê
 * estoque vê todas as filiais da empresa (para vender de outra filial). A permissão `stock.view` é
 * conferida pela rota.
 */

type BalanceRow = Pick<IStockBalance, "productId" | "branchId" | "disponivel" | "reservado" | "emTransito" | "previsaoChegada" | "estoqueMinimo" | "atualizadoEm">
type ProductRow = Pick<IProduct, "_id" | "sku" | "nome" | "categoria" | "unidade">

const PRODUCT_LIMIT = 2000
const LOOKUP_LIMIT = 30

export async function getStockSettings(companyId: string): Promise<StockSettingsDto> {
    const source = await getEntitySource(companyId, "estoque")
    return { ativo: Boolean(source), fonte: source ? { nome: source.nome, conector: source.conector } : null }
}

/** Filiais ativas da empresa pelo nome; `firstId` (filial do cliente) vem primeiro. */
export async function stockBranches(companyId: string, firstId: string | null = null): Promise<StockBranchRef[]> {
    const rows = (await Branch.find({ companyId, ativa: true }).select("_id codigo nome").lean()) as Array<{ _id: Types.ObjectId; codigo: string; nome: string }>
    const branches = rows.map((row) => ({ id: String(row._id), codigo: row.codigo, nome: row.nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    const first = firstId ? branches.find((branch) => branch.id === firstId) : undefined
    return first ? [first, ...branches.filter((branch) => branch !== first)] : branches
}

export function toStockCell(balance: BalanceRow, now: Date): StockCell {
    const { situacao, desatualizado } = stockStatus(balance, now)
    return {
        filialId: String(balance.branchId),
        disponivel: balance.disponivel,
        reservado: balance.reservado ?? null,
        emTransito: balance.emTransito ?? null,
        previsaoChegada: balance.previsaoChegada ? new Date(balance.previsaoChegada).toISOString().slice(0, 10) : null,
        estoqueMinimo: balance.estoqueMinimo ?? null,
        atualizadoEm: new Date(balance.atualizadoEm).toISOString(),
        situacao,
        desatualizado,
    }
}

/** Saldos por produto → filial. */
async function balanceMap(companyId: string, productIds: readonly Types.ObjectId[] | null, branchIds: readonly string[]): Promise<Map<string, Map<string, BalanceRow>>> {
    const filter: Record<string, unknown> = { companyId, branchId: { $in: branchIds.map((id) => new Types.ObjectId(id)) } }
    if (productIds) filter.productId = { $in: productIds }
    const rows = (await StockBalance.find(filter).select("productId branchId disponivel reservado emTransito previsaoChegada estoqueMinimo atualizadoEm").lean()) as BalanceRow[]
    const map = new Map<string, Map<string, BalanceRow>>()
    for (const row of rows) {
        const key = String(row.productId)
        const byBranch = map.get(key) ?? new Map<string, BalanceRow>()
        byBranch.set(String(row.branchId), row)
        map.set(key, byBranch)
    }
    return map
}

function toRow(product: ProductRow, branches: readonly StockBranchRef[], balances: Map<string, Map<string, BalanceRow>>, now: Date): ProductStockRow {
    const byBranch = balances.get(String(product._id))
    return {
        productId: String(product._id),
        sku: product.sku,
        nome: product.nome,
        categoria: product.categoria ?? "",
        unidade: product.unidade || "un",
        saldos: branches.map((branch) => {
            const balance = byBranch?.get(branch.id)
            return balance ? toStockCell(balance, now) : emptyStockCell(branch.id)
        }),
    }
}

/** Tela Estoque: produtos ativos, filtros de filial (colunas), categoria e situação (em alguma filial mostrada). */
export async function listStockMatrix(ctx: CompanyContext, query: StockListQuery, now = new Date()): Promise<StockMatrixDto> {
    await dbConnect()
    const empty: StockMatrixDto = { ativo: false, filiais: [], todasFiliais: [], items: [], categorias: [], total: 0 }
    if (!(await getStockSettings(ctx.companyId)).ativo) return empty
    const all = await stockBranches(ctx.companyId)
    const filiais = query.filial?.length ? all.filter((branch) => query.filial!.includes(branch.id)) : all
    const base = { companyId: ctx.companyId, ativo: true }
    const filter: Record<string, unknown> = { ...base }
    if (query.categoria?.length) filter.categoria = { $in: query.categoria }
    const [rows, categorias] = await Promise.all([
        Product.find(filter).select("_id sku nome categoria unidade").sort({ nome: 1 }).limit(PRODUCT_LIMIT).lean() as Promise<ProductRow[]>,
        Product.distinct("categoria", base) as Promise<string[]>,
    ])
    const matched = rows.filter((product) => matchesSearch(query.busca ?? "", product.nome, product.sku))
    const balances = await balanceMap(
        ctx.companyId,
        matched.map((product) => product._id),
        filiais.map((branch) => branch.id),
    )
    const situacoes = query.situacao ?? []
    const items = matched.map((product) => toRow(product, filiais, balances, now)).filter((row) => situacoes.length === 0 || row.saldos.some((cell) => situacoes.includes(cell.situacao)))
    return { ativo: true, filiais, todasFiliais: all, items, categorias: categorias.filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR")), total: items.length }
}

/** Filial do cliente (só para ordenar as filiais); cliente de outra empresa = sem filial. */
async function clientBranchId(companyId: string, clienteId: string | undefined): Promise<string | null> {
    if (!clienteId || !Types.ObjectId.isValid(clienteId)) return null
    const client = (await Client.findOne({ _id: clienteId, companyId }).select("filialId").lean()) as { filialId?: Types.ObjectId | null } | null
    return client?.filialId ? String(client.filialId) : null
}

/** Estoque de produtos em todas as filiais: pelos ids (ficha, cotação, ofertas, campanhas) ou pela busca (Consultar estoque). */
export async function lookupStock(ctx: CompanyContext, query: StockLookupQuery, now = new Date()): Promise<StockLookupDto> {
    await dbConnect()
    if (!(await getStockSettings(ctx.companyId)).ativo) return { ativo: false, filiais: [], clienteFilialId: null, items: [] }
    const clienteFilialId = await clientBranchId(ctx.companyId, query.clienteId)
    const filiais = await stockBranches(ctx.companyId, clienteFilialId)
    const filter: Record<string, unknown> = { companyId: ctx.companyId }
    const ids = (query.productIds ?? []).filter((id) => Types.ObjectId.isValid(id))
    if (query.productIds) filter._id = { $in: ids.map((id) => new Types.ObjectId(id)) }
    else filter.ativo = true
    const rows = query.productIds && ids.length === 0 ? [] : ((await Product.find(filter).select("_id sku nome categoria unidade").sort({ nome: 1 }).limit(PRODUCT_LIMIT).lean()) as ProductRow[])
    const matched = query.productIds ? rows : rows.filter((product) => matchesSearch(query.busca ?? "", product.nome, product.sku)).slice(0, LOOKUP_LIMIT)
    const balances = await balanceMap(
        ctx.companyId,
        matched.map((product) => product._id),
        filiais.map((branch) => branch.id),
    )
    return { ativo: true, filiais, clienteFilialId, items: matched.map((product) => toRow(product, filiais, balances, now)) }
}

/** Ficha do produto: o produto em todas as filiais (404 de outra empresa). */
export async function getProductStock(ctx: CompanyContext, productId: string, now = new Date()): Promise<StockLookupDto> {
    if (!Types.ObjectId.isValid(productId)) throw new DomainError(404, "Produto não encontrado")
    await dbConnect()
    if (!(await Product.exists({ _id: productId, companyId: ctx.companyId }))) throw new DomainError(404, "Produto não encontrado")
    return lookupStock(ctx, { productIds: [productId] }, now)
}

/**
 * Filial do estoque da lista de produtos: a pedida (se ativa) ou a primeira filial da pessoa, senão a
 * primeira filial ativa da empresa.
 */
export async function branchStock(ctx: CompanyContext, filialId: string | undefined, productIds: readonly Types.ObjectId[], now = new Date()): Promise<BranchStockDto & { filiais: StockBranchRef[] }> {
    if (!(await getStockSettings(ctx.companyId)).ativo) return { ativo: false, filialId: null, saldos: {}, filiais: [] }
    const filiais = await stockBranches(ctx.companyId)
    const ids = new Set(filiais.map((branch) => branch.id))
    const chosen = (filialId && ids.has(filialId) ? filialId : null) ?? ctx.filialIds.find((id) => ids.has(id)) ?? filiais[0]?.id ?? null
    if (!chosen) return { ativo: true, filialId: null, saldos: {}, filiais }
    const balances = await balanceMap(ctx.companyId, productIds, [chosen])
    const saldos: Record<string, StockCell> = {}
    for (const productId of productIds) {
        const balance = balances.get(String(productId))?.get(chosen)
        saldos[String(productId)] = balance ? toStockCell(balance, now) : emptyStockCell(chosen)
    }
    return { ativo: true, filialId: chosen, saldos, filiais }
}

/** Estoque de um produto nas filiais de uma campanha: o disponível somado, se há estoque e o aviso. */
export interface CampaignStockEntry {
    disponivel: number
    temEstoque: boolean
    aviso: BranchStockWarning | null
}

/**
 * Seletor de produtos da campanha (issue #153): o estoque de cada produto nas filiais do segmento
 * (`filialIds` `null` = todas as filiais ativas da empresa), sem limite de ids. Só filiais ativas da
 * própria empresa contam. Sem fonte de estoque: `ativo: false`.
 */
export async function campaignBranchStock(ctx: CompanyContext, filialIds: readonly string[] | null, products: readonly ProductRow[], now = new Date()): Promise<{ ativo: boolean; saldos: Map<string, CampaignStockEntry> }> {
    const saldos = new Map<string, CampaignStockEntry>()
    if (!(await getStockSettings(ctx.companyId)).ativo) return { ativo: false, saldos }
    const all = await stockBranches(ctx.companyId)
    const filiais = filialIds ? all.filter((branch) => filialIds.includes(branch.id)) : all
    const balances = filiais.length
        ? await balanceMap(
              ctx.companyId,
              products.map((product) => product._id),
              filiais.map((branch) => branch.id),
          )
        : new Map<string, Map<string, BalanceRow>>()
    for (const product of products) {
        const row = toRow(product, filiais, balances, now)
        saldos.set(row.productId, { disponivel: availableInBranches(row, null), temEstoque: hasStockInBranches(row, null), aviso: branchStockWarning(row, null) })
    }
    return { ativo: true, saldos }
}

/**
 * Agente Vendedor (issue #116, seção 6): só se há ou não, sem quantidade, na filial do cliente.
 * Disponível ou Estoque baixo = "disponivel"; Sem estoque = "sem_estoque"; Desatualizado, Sem
 * informação ou cliente sem filial = "indeterminado" (o agente não afirma). `null` = sem fonte.
 */
export async function agentStockAnswers(companyId: string, filialId: string | null, productIds: readonly string[], now = new Date()): Promise<AgentStockItem[] | null> {
    await dbConnect()
    if (!(await getStockSettings(companyId)).ativo) return null
    const ids = productIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
    if (ids.length === 0) return []
    const products = (await Product.find({ companyId, _id: { $in: ids } }).select("_id nome").lean()) as Array<{ _id: Types.ObjectId; nome: string }>
    const balances = filialId ? await balanceMap(companyId, ids, [filialId]) : new Map<string, Map<string, BalanceRow>>()
    return products.map((product) => {
        const balance = filialId ? balances.get(String(product._id))?.get(filialId) : undefined
        const { situacao, desatualizado } = stockStatus(balance ?? null, now)
        const resposta: AgentStockAnswer = desatualizado || situacao === "sem_informacao" ? "indeterminado" : situacao === "sem_estoque" ? "sem_estoque" : "disponivel"
        return { id: String(product._id), nome: product.nome, resposta }
    })
}
