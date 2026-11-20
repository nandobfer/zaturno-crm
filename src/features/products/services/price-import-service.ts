import { Types, type AnyBulkWriteOperation } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Offer } from "@/lib/db/models/Offer"
import { Product, type IProduct, type IProductPrice } from "@/lib/db/models/Product"
import { ProductImport, type IProductImport } from "@/lib/db/models/ProductImport"
import { recordAudit } from "@/lib/audit/record"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { buildTemplateWorkbook } from "@/features/spreadsheet-import/utils/spreadsheet"
import { brasiliaDay, brasiliaDayStart, endsOnOrAfter } from "@/features/offers/constants"
import { itemLines } from "@/features/offers/lines"
import { PRODUCTS_EVENT } from "../constants"
import { classifyPriceImport, PRICE_SKU_HEADERS, type PriceImportOffer } from "../price-import"
import type { PriceImportBody } from "../schemas"
import type { PriceImportHistoryDto, PriceImportPreviewDto, PriceImportResultDto, PriceImportSheetDto } from "../types"
import { publishCatalogEvent } from "./catalog-events"
import { listPaymentConditions } from "./payment-condition-service"

/**
 * Importação da tabela de preços (ADR 0004, fase 4; permissão `products.prices.import`): prévia,
 * gravação com início de vigência, histórico (`product_imports`) e cancelamento da agendada.
 * Regra de cada linha em `../price-import.ts`.
 */

const HISTORY_LIMIT = 50

export async function priceImportTemplate(companyId: string): Promise<Uint8Array> {
    const conditions = (await listPaymentConditions(companyId)).filter((item) => !item.arquivado)
    const example = (parcelas: number, modo: string) => (parcelas <= 1 ? 1500 : modo === "parcela" ? Math.round((1575 / parcelas) * 100) / 100 : 1575)
    return buildTemplateWorkbook(
        [
            { header: "SKU", example: "443664", width: 14 },
            // Só conferência na prévia (nunca gravada); a tabela não cria produto. "Descrição" e "Nome" também valem.
            { header: "Nome (conferência)", example: "PNEU 295/80R22.5", width: 36 },
            ...conditions.map((item) => ({ header: item.rotulo, example: example(item.parcelas, item.valorInformado), width: Math.max(12, item.rotulo.length + 2) })),
        ],
        ["TODAS", "PR - Exemplo"],
    )
}

async function analyze(ctx: CompanyContext, body: PriceImportBody, now: Date) {
    if (body.vigenteDesde < brasiliaDay(now)) throw new DomainError(422, "A data de início não pode ser passada: o preço antigo já foi usado em cotações", "PRICE_DATE_IN_PAST", { campo: "vigenteDesde" })
    await dbConnect()
    const vigenteDesde = brasiliaDayStart(body.vigenteDesde)
    const conditions = (await listPaymentConditions(ctx.companyId)).filter((item) => !item.arquivado)
    const skus = [...new Set(body.abas.flatMap((aba) => aba.linhas.flatMap((row) => PRICE_SKU_HEADERS.map((key) => String(row.celulas[key] ?? "").trim().toUpperCase()))).filter(Boolean))]
    const products = (await Product.find({ companyId: ctx.companyId, sku: { $in: skus } })
        .select("_id sku precos ativo")
        .lean()) as Array<Pick<IProduct, "_id" | "sku" | "precos" | "ativo">>
    const [offers, branches] = await Promise.all([
        Offer.find({ companyId: ctx.companyId, ativa: true, "itens.productId": { $in: products.map((item) => item._id) }, ...endsOnOrAfter(vigenteDesde) })
            .select("codigo nome filiais itens")
            .lean(),
        Branch.find({ companyId: ctx.companyId }).select("_id uf").lean(),
    ])
    const branchUf = new Map(branches.map((branch) => [String(branch._id), String(branch.uf ?? "")]))
    const sheets = classifyPriceImport(body.abas, {
        conditions,
        vigenteDesde,
        products: new Map(products.map((item) => [item.sku, { id: String(item._id), ativo: item.ativo !== false, precos: item.precos ?? [] }])),
        offers: offers.map(
            (offer): PriceImportOffer => ({
                codigo: offer.codigo,
                nome: offer.nome,
                ufs: offer.filiais === "todas" ? "todas" : offer.filiais.map((id) => branchUf.get(String(id)) ?? ""),
                itens: (offer.itens ?? []).map((item) => ({ productId: String(item.productId), linhas: itemLines(item) })),
            }),
        ),
    })
    return { sheets, products, vigenteDesde }
}

export async function validatePriceImport(ctx: CompanyContext, body: PriceImportBody, now = new Date()): Promise<PriceImportPreviewDto> {
    const { sheets, vigenteDesde } = await analyze(ctx, body, now)
    return { vigenteDesde: body.vigenteDesde, agendada: vigenteDesde.getTime() > now.getTime(), abas: sheets }
}

const writable = (sheet: PriceImportSheetDto) => sheet.linhas.filter((row) => row.status === "nova" || row.status === "atualizacao")

export async function importPrices(ctx: CompanyContext, body: PriceImportBody, now = new Date()): Promise<PriceImportResultDto> {
    const { sheets, products, vigenteDesde } = await analyze(ctx, body, now)
    const wanted = body.ufs ? new Set(body.ufs) : null
    const chosen = sheets.filter((sheet) => sheet.uf && (!wanted || wanted.has(sheet.uf)))
    const rows = chosen.flatMap((sheet) => writable(sheet).map((row) => ({ uf: sheet.uf!, row })))
    if (rows.length === 0) throw new DomainError(422, "Nenhum preço novo ou alterado nas UFs escolhidas", "NOTHING_TO_IMPORT")

    const importacaoId = new Types.ObjectId()
    const bySku = new Map(products.map((item) => [item.sku, item]))
    const entries = new Map<string, IProductPrice[]>()
    for (const { uf, row } of rows) entries.set(row.sku, [...(entries.get(row.sku) ?? []), { uf, vigenteDesde, valores: row.valores, importacaoId }])
    const ops: AnyBulkWriteOperation<IProduct>[] = [...entries].map(([sku, novas]) => {
        const product = bySku.get(sku)!
        const replaced = new Set(novas.map((entry) => entry.uf))
        const kept = (product.precos ?? []).filter((entry) => !(replaced.has(entry.uf) && new Date(entry.vigenteDesde).getTime() === vigenteDesde.getTime()))
        return {
            updateOne: {
                filter: { _id: product._id, companyId: new Types.ObjectId(ctx.companyId) },
                // A origem é de como o produto foi cadastrado: importar preços não a muda (D-P16).
                update: { $set: { precos: [...kept, ...novas], updatedBy: ctx.auth.authId, updatedAt: now } },
            },
        }
    })
    await Product.bulkWrite(ops, { ordered: false })

    const count = (status: string) => chosen.reduce((total, sheet) => total + sheet.linhas.filter((row) => row.status === status).length, 0)
    const totais = { novas: count("nova"), atualizadas: count("atualizacao"), semAlteracao: count("sem_alteracao"), erros: count("erro") }
    const ufs = chosen.map((sheet) => sheet.uf!)
    const usuario = { authId: ctx.auth.authId, nome: ctx.auth.user.nome || ctx.auth.user.email || "" }
    await ProductImport.create({ _id: importacaoId, companyId: ctx.companyId, tipo: "precos", arquivoNome: body.arquivoNome ?? "", vigenteDesde, ufs, totais, usuario, createdBy: ctx.auth.authId, updatedBy: ctx.auth.authId })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoPrecos",
        entidadeId: String(importacaoId),
        acao: "IMPORTAR",
        depois: { arquivoNome: body.arquivoNome ?? null, vigenteDesde: body.vigenteDesde, ufs, ...totais },
    })
    await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, { origem: "planilha" })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ importacaoId: String(importacaoId), ufs, produtos: ops.length, ...totais }, "[products] Tabela de preços importada")
    return { importacaoId: String(importacaoId), ufs, gravadas: rows.length, semAlteracao: totais.semAlteracao, recusadas: totais.erros, agendada: vigenteDesde.getTime() > now.getTime() }
}

function historyDto(doc: IProductImport, now: Date): PriceImportHistoryDto {
    return {
        id: String(doc._id),
        arquivoNome: doc.arquivoNome,
        vigenteDesde: brasiliaDay(doc.vigenteDesde),
        ufs: doc.ufs,
        usuario: doc.usuario?.nome ?? "",
        criadoEm: (doc.createdAt ?? now).toISOString(),
        totais: doc.totais,
        situacao: doc.canceladaEm ? "cancelada" : doc.vigenteDesde.getTime() > now.getTime() ? "agendada" : "aplicada",
        canceladaEm: doc.canceladaEm ? doc.canceladaEm.toISOString() : null,
    }
}

// ponytail: as 50 mais recentes; paginar quando o histórico da tela precisar ir além.
export async function listPriceImports(ctx: CompanyContext, now = new Date()): Promise<PriceImportHistoryDto[]> {
    await dbConnect()
    const docs = await ProductImport.find({ companyId: ctx.companyId, tipo: "precos" }).sort({ createdAt: -1 }).limit(HISTORY_LIMIT).lean()
    return docs.map((doc) => historyDto(doc, now))
}

/** Cancela uma importação AGENDADA: tira dos produtos os preços dela (os já vigentes não se apagam). */
export async function cancelPriceImport(ctx: CompanyContext, id: string, now = new Date()): Promise<PriceImportHistoryDto> {
    await dbConnect()
    const doc = Types.ObjectId.isValid(id) ? await ProductImport.findOne({ _id: id, companyId: ctx.companyId }).lean() : null
    if (!doc) throw new DomainError(404, "Importação não encontrada", "NOT_FOUND")
    if (doc.canceladaEm) throw new DomainError(422, "Esta importação já foi cancelada", "IMPORT_ALREADY_CANCELLED")
    if (doc.vigenteDesde.getTime() <= now.getTime()) throw new DomainError(422, "A tabela já está valendo: para mudar os preços, importe uma tabela nova", "PRICE_ALREADY_EFFECTIVE")

    const removed = await Product.updateMany({ companyId: ctx.companyId, "precos.importacaoId": doc._id }, { $pull: { precos: { importacaoId: doc._id, vigenteDesde: { $gt: now } } }, $set: { updatedBy: ctx.auth.authId, updatedAt: now } })
    const canceladaPor = { authId: ctx.auth.authId, nome: ctx.auth.user.nome || ctx.auth.user.email || "" }
    await ProductImport.updateOne({ _id: doc._id, companyId: ctx.companyId }, { $set: { canceladaEm: now, canceladaPor } })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoPrecos",
        entidadeId: String(doc._id),
        acao: "ATUALIZAR",
        antes: { situacao: "agendada" },
        depois: { situacao: "cancelada", produtos: removed.modifiedCount },
    })
    await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, { origem: "planilha" })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ importacaoId: id, produtos: removed.modifiedCount }, "[products] Importação de preços agendada cancelada")
    return historyDto({ ...doc, canceladaEm: now, canceladaPor }, now)
}

