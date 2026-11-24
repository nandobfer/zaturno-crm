import { Types, type AnyBulkWriteOperation } from "mongoose"
import type { z } from "zod"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { publishCatalogEvent } from "@/features/products/services/catalog-events"
import { listPaymentConditions } from "@/features/products/services/payment-condition-service"
import { PRODUCTS_EVENT, type ProductOrigin } from "@/features/products/constants"
import { ALL_UFS, resolvePrice, withBasePrice, withPriceRow, type ProductPriceEntry } from "@/features/products/pricing"
import { activeBasePriceIssue, PRICE_POSITIVE_MESSAGE, priceValuesRule } from "@/features/products/price-rules"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import type { CustomFieldDto, CustomFieldValues } from "@/features/custom-fields/types"
import { externalProductSchema } from "../schemas"
import { markSyncSuccess, type SourceRef } from "../services/data-source-service"
import type { EntityApplyResult } from "./result"
import { changedCustomFields } from "./custom-fields"
import { ignoreTracker, itemCode } from "./result"

/**
 * Motor de produtos: grava produtos do formato do CRM, venham da API de entrada ou da
 * planilha (`upsertProducts` é a gravação das duas). Upsert pelo `sku` na empresa (maiúsculas);
 * a imagem não vem da fonte (é enviada na tela). Nada é apagado: desativar é `ativo: false`.
 */

type PriceRow = { uf: string; vigenteDesde: Date; valores: Record<string, number> }

export interface ProductWrite {
    sku: string
    nome: string
    descricao: string
    categoria: string
    unidade: string
    /** Preço à vista de Todas as UFs a partir de hoje (planilha e `preco` da API). */
    preco?: number
    /** Linhas por UF e dia (API de entrada), gravadas depois do `preco`. */
    precos?: PriceRow[]
    /** Campos personalizados já validados; só os que mudaram são gravados. */
    campos?: CustomFieldValues
    ativo: boolean
}

function nextPrices(current: readonly ProductPriceEntry[] | undefined, product: Pick<ProductWrite, "preco" | "precos">, now: Date): ProductPriceEntry[] {
    let precos = product.preco === undefined ? [...(current ?? [])] : withBasePrice(current, product.preco, now)
    for (const row of product.precos ?? []) precos = withPriceRow(precos, row)
    return precos
}

/**
 * Grava os produtos e devolve quantos eram novos e quantos já existiam. O `preco` vira a linha
 * "Todas as UFs" a partir de hoje e as linhas de `precos` entram depois (histórico só quando o valor
 * muda — `withBasePrice`/`withPriceRow`); a origem passa a ser a de quem gravou (`planilha` ou `api`).
 */
export async function upsertProducts(companyId: string, products: ProductWrite[], actor: string, now: Date, origem: Exclude<ProductOrigin, "manual">): Promise<{ criados: number; atualizados: number }> {
    if (products.length === 0) return { criados: 0, atualizados: 0 }
    const skus = products.map((product) => product.sku.toUpperCase())
    const existing = new Map(
        (
            (await Product.find({ companyId, sku: { $in: skus } })
                .select("sku precos campos")
                .lean()) as Pick<IProduct, "sku" | "precos" | "campos">[]
        ).map((product) => [product.sku, product]),
    )
    const companyOid = new Types.ObjectId(companyId)
    const ops: AnyBulkWriteOperation[] = products.map((product) => {
        const current = existing.get(product.sku.toUpperCase())
        return {
            updateOne: {
                filter: { companyId: companyOid, sku: product.sku.toUpperCase() },
                update: {
                    $set: {
                        nome: product.nome,
                        descricao: product.descricao,
                        categoria: product.categoria,
                        unidade: product.unidade || "un",
                        precos: nextPrices(current?.precos, product, now),
                        ...(product.campos ? changedCustomFields(current?.campos as CustomFieldValues | undefined, product.campos) : {}),
                        origem: { tipo: origem, em: now },
                        ativo: product.ativo,
                        updatedBy: actor,
                        updatedAt: now,
                    },
                    $setOnInsert: { imagem: null, createdBy: actor, createdAt: now },
                },
                upsert: true,
            },
        }
    })
    await Product.bulkWrite(ops as never, { ordered: false })
    const criados = skus.filter((sku) => !existing.has(sku)).length
    return { criados, atualizados: products.length - criados }
}

type ExternalProductData = z.output<typeof externalProductSchema>

/**
 * Linhas de preço de UM produto: dia omitido ou passado = hoje (Brasília); condição precisa existir e
 * estar ativa; a mesma UF duas vezes no mesmo dia e produto novo sem o preço de Todas as UFs valendo
 * hoje são recusados (o produto é ignorado com o motivo). Valores por `priceValuesRule`: `null` = sem
 * preço; à vista 0 = grátis (ZC-35); 0 nas demais condições recusa no produto ativo e sai no inativo (#54).
 */
export function productPriceRows(product: ExternalProductData, conditions: ReadonlySet<string>, isNew: boolean, today: string, ativo = product.ativo ?? true): { rows: PriceRow[] } | { motivo: string } {
    const rows: PriceRow[] = []
    const seen = new Set<string>()
    for (const row of product.precos ?? []) {
        const unknown = Object.keys(row.valores).filter((chave) => !conditions.has(chave))
        if (unknown.length) return { motivo: `condição de pagamento inexistente ou arquivada: ${unknown.join(", ")}` }
        const where = row.uf === ALL_UFS ? "Todas as UFs" : row.uf
        const rule = priceValuesRule(row.valores, ativo)
        if ("erro" in rule) return { motivo: `${PRICE_POSITIVE_MESSAGE} (${where}, ${rule.chave})` }
        const dia = !row.vigenteDesde || row.vigenteDesde < today ? today : row.vigenteDesde
        const key = `${row.uf}|${dia}`
        if (seen.has(key)) return { motivo: `preço de ${where} repetido no dia ${dia}` }
        seen.add(key)
        rows.push({ uf: row.uf, vigenteDesde: brasiliaDayStart(dia), valores: rule.valores })
    }
    if (isNew && product.preco === undefined && !seen.has(`${ALL_UFS}|${today}`)) return { motivo: "produto novo sem o preço de Todas as UFs a partir de hoje" }
    return { rows }
}

/** Campos de UM produto: os campos ativos de produto da empresa (são das pessoas; a API também preenche). */
function productFieldValues(defs: readonly CustomFieldDto[], raw: Record<string, unknown>): { values: CustomFieldValues } | { motivo: string } {
    const parsed = buildCustomFieldValuesSchema(defs).safeParse(raw)
    if (parsed.success) return { values: parsed.data }
    return { motivo: Object.values(customFieldIssues(parsed.error))[0] ?? "campos inválidos" }
}

/** Produtos da fonte (API de entrada): valida cada um sozinho e grava. */
export async function applyExternalProducts({
    companyId,
    source,
    items,
    now,
    token,
}: {
    companyId: string
    source: SourceRef
    items: unknown[]
    now: Date
    token?: string
}): Promise<EntityApplyResult> {
    const tracker = ignoreTracker()
    const result: EntityApplyResult = {
        companyId,
        recebidos: items.length,
        criados: 0,
        atualizados: 0,
        ignorados: tracker.ignorados,
        detalhes: tracker.detalhes,
    }
    const valid: Array<{ data: ExternalProductData; indice: number }> = []
    items.forEach((raw, indice) => {
        const parsed = externalProductSchema.safeParse(raw)
        if (!parsed.success) return tracker.ignore("dados inválidos", indice, itemCode(raw, "sku"))
        valid.push({ data: parsed.data, indice })
    })
    // Condições, campos e produtos já cadastrados só são consultados quando o lote precisa.
    const conditions = new Set(valid.some(({ data }) => data.precos) ? (await listPaymentConditions(companyId)).filter((item) => !item.arquivado).map((item) => item.chave) : [])
    const fieldDefs = valid.some(({ data }) => data.campos) ? await getActiveCustomFields(companyId, "produtos") : []
    // Os já cadastrados (com os preços): produto novo sem `preco` e o à vista final do produto ativo (#54).
    const skus = valid.map(({ data }) => data.sku.toUpperCase())
    const stored = new Map(
        (skus.length ? ((await Product.find({ companyId, sku: { $in: skus } }).select("sku precos").lean()) as Pick<IProduct, "sku" | "precos">[]) : []).map((product) => [product.sku, product.precos ?? []] as const),
    )
    const today = brasiliaDay(now)

    const products: ProductWrite[] = []
    const seen = new Set<string>()
    for (const { data, indice } of valid) {
        const sku = data.sku.toUpperCase()
        if (seen.has(sku)) {
            tracker.ignore("SKU repetido no lote", indice, sku)
            continue
        }
        seen.add(sku)
        const ativo = data.ativo ?? true
        const prices = productPriceRows(data, conditions, !stored.has(sku), today, ativo)
        if ("motivo" in prices) {
            tracker.ignore(prices.motivo, indice, sku)
            continue
        }
        // O à vista de Todas as UFs que vale hoje depois desta gravação (o `preco` e as linhas de hoje).
        const priceIssue = activeBasePriceIssue(ativo, resolvePrice(nextPrices(stored.get(sku), { preco: data.preco, precos: prices.rows }, now), { data: now }))
        if (priceIssue) {
            tracker.ignore(priceIssue, indice, sku)
            continue
        }
        const fields = data.campos ? productFieldValues(fieldDefs, data.campos) : null
        if (fields && "motivo" in fields) {
            tracker.ignore(fields.motivo, indice, sku)
            continue
        }
        products.push({
            sku,
            nome: data.nome,
            descricao: (data.descricao ?? "").trim(),
            categoria: (data.categoria ?? "").trim(),
            unidade: data.unidade || "un",
            preco: data.preco,
            precos: prices.rows,
            campos: fields?.values,
            ativo,
        })
    }
    result.detalhes.sort((a, b) => a.indice - b.indice)
    const { criados, atualizados } = await upsertProducts(companyId, products, SYSTEM_USER, now, "api")
    result.criados = criados
    result.atualizados = atualizados
    await markSyncSuccess(source.id, "produtos", now)
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "SincronizacaoFonte",
        entidadeId: "produtos",
        acao: "IMPORTAR",
        depois: {
            ...result,
            companyId: undefined,
            detalhes: undefined,
            fonte: source.nome,
            conector: source.conector,
            token,
        },
    })
    if (products.length) await publishCatalogEvent(companyId, PRODUCTS_EVENT, { origem: "fonte" })
    loggerFor({ companyId }).info(
        {
            ...result,
            detalhes: result.detalhes.length,
            fonte: source.conector,
            entidade: "produtos",
        },
        "[fontes] Dados gravados",
    )
    return result
}
