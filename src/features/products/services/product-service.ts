import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { Offer, type IOffer } from "@/lib/db/models/Offer"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { uploadFile } from "@/lib/storage/s3"
import { productImageKey } from "@/lib/storage/keys"
import { matchesSearch } from "@/lib/text/search"
import { brasiliaDay, finalPrice, offerSituation } from "@/features/offers/constants"
import { itemLines } from "@/features/offers/lines"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { prepareCustomFieldValues } from "@/features/custom-fields/services/custom-field-values"
import type { CustomFieldDto, CustomFieldValues } from "@/features/custom-fields/types"
import { offerScopeFilter } from "@/features/offers/services/offer-service"
import { decodeFieldFilter, fieldFilterQuery, isActiveFilter } from "@/features/custom-fields/filters"
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_TYPES, PRODUCTS_EVENT } from "../constants"
import type { ProductData, ProductListQuery, ProductSort } from "../schemas"
import type { ProductDto, ProductListResponse, ProductOfferSummary, ProductOptionDto, ProductPriceDto } from "../types"
import { ALL_UFS, basePrice, basePriceTimeline, conditionTimelines, priceSituation, ufPriceSummary, withBasePrice } from "../pricing"
import { publishCatalogEvent } from "./catalog-events"
import { productImageUrl } from "./product-image"
import { branchStock, campaignBranchStock, type CampaignStockEntry } from "@/features/stock/services/stock-service"

/**
 * Produtos da empresa (catálogo, sem escopo de filial): SKU único na empresa, preço, imagem no S3
 * e ativo. Excluir só sem oferta usando o produto (senão 409: desative). O resumo das ofertas de
 * cada produto respeita o escopo de filial de quem vê ofertas.
 */

interface OfferSummaryRow {
    ofertas: number
    vigente: ProductOfferSummary | null
}

/** Ofertas visíveis ao usuário que contêm cada produto: total e a vigente de menor preço. */
async function offerSummaries(ctx: CompanyContext, products: IProduct[], now = new Date()): Promise<Map<string, OfferSummaryRow>> {
    const map = new Map<string, OfferSummaryRow>()
    if (products.length === 0 || !ctx.can("offers.view")) return map
    const byId = new Map(products.map((product) => [String(product._id), product]))
    const offers = (await Offer.find({
        ...(await offerScopeFilter(ctx)),
        "itens.productId": { $in: products.map((product) => product._id) },
    })
        .select("_id nome ativa vigencia itens")
        .lean()) as Array<Pick<IOffer, "_id" | "nome" | "ativa" | "vigencia" | "itens">>
    for (const offer of offers) {
        const situacao = offerSituation({ ativa: offer.ativa !== false, vigencia: offer.vigencia }, now)
        for (const item of offer.itens) {
            const product = byId.get(String(item.productId))
            if (!product) continue
            const row = map.get(String(product._id)) ?? { ofertas: 0, vigente: null }
            row.ofertas += 1
            if (situacao === "vigente") {
                // Menor preço final de "Todas as UFs" entre as linhas do produto (#267; sem desconto = preço cheio).
                const cheio = basePrice(product.precos)
                const preco = Math.min(...itemLines(item).map((line) => (line.desconto ? finalPrice(cheio, line.desconto) : cheio)))
                if (!row.vigente || preco < row.vigente.preco)
                    row.vigente = {
                        id: String(offer._id),
                        nome: offer.nome,
                        situacao,
                        preco,
                    }
            }
            map.set(String(product._id), row)
        }
    }
    return map
}

/** Linhas de preço com a situação de hoje: "Todas as UFs" primeiro, UFs em ordem, mais recentes antes. */
export function pricesDto(product: Pick<IProduct, "precos">, now = new Date()): ProductPriceDto[] {
    const precos = product.precos ?? []
    return precos
        .map((entry) => ({
            uf: entry.uf,
            vigenteDesde: brasiliaDay(entry.vigenteDesde),
            valores: { ...entry.valores },
            situacao: priceSituation(precos, entry, now),
            importada: Boolean(entry.importacaoId),
        }))
        .sort((a, b) => (a.uf === b.uf ? b.vigenteDesde.localeCompare(a.vigenteDesde) : a.uf === ALL_UFS ? -1 : b.uf === ALL_UFS ? 1 : a.uf.localeCompare(b.uf)))
}

/** Só os campos ativos que a pessoa vê (mesma regra da ficha do cliente). */
function visibleValues(product: Pick<IProduct, "campos">, defs: CustomFieldDto[]): CustomFieldValues {
    const stored = (product.campos ?? {}) as CustomFieldValues
    return Object.fromEntries(defs.filter((def) => def.chave in stored).map((def) => [def.chave, stored[def.chave]!]))
}

function ufPriceDto(product: Pick<IProduct, "precos">, uf: string, now: Date): ProductDto["precoUf"] {
    const summary = ufPriceSummary(product.precos, uf, now)
    return { ...summary, proximo: summary.proximo ? { vigenteDesde: brasiliaDay(summary.proximo.vigenteDesde), valor: summary.proximo.valor } : null }
}

async function toDto(product: IProduct, summary: OfferSummaryRow | undefined, defs: CustomFieldDto[], uf = ALL_UFS, now = new Date()): Promise<ProductDto> {
    return {
        id: String(product._id),
        sku: product.sku,
        nome: product.nome,
        descricao: product.descricao ?? "",
        categoria: product.categoria ?? "",
        unidade: product.unidade ?? "un",
        preco: basePrice(product.precos),
        precosBase: basePriceTimeline(product.precos, now),
        precosCondicoes: conditionTimelines(product.precos, now),
        precos: pricesDto(product, now),
        precoUf: ufPriceDto(product, uf, now),
        origem: { tipo: product.origem?.tipo ?? "manual", em: product.origem?.em ? new Date(product.origem.em).toISOString() : null },
        campos: visibleValues(product, defs),
        imagemUrl: await productImageUrl(product.imagem?.key),
        ativo: product.ativo !== false,
        ofertas: summary?.ofertas ?? 0,
        ofertaVigente: summary?.vigente ?? null,
        atualizadoEm: product.updatedAt ? new Date(product.updatedAt).toISOString() : null,
    }
}

const SORTERS: Record<ProductSort, (a: ProductDto, b: ProductDto) => number> = {
    nome: (a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, "pt-BR"),
    // Sem preço na UF vai para o fim nas duas direções.
    preco_asc: (a, b) => (a.precoUf.valor ?? Infinity) - (b.precoUf.valor ?? Infinity),
    preco_desc: (a, b) => (b.precoUf.valor ?? -Infinity) - (a.precoUf.valor ?? -Infinity),
    atualizado: (a, b) => (b.atualizadoEm ?? "").localeCompare(a.atualizadoEm ?? ""),
}

export async function listProducts(ctx: CompanyContext, query: ProductListQuery, now = new Date()): Promise<ProductListResponse> {
    await dbConnect()
    const base = { companyId: ctx.companyId }
    const uf = query.uf ?? ALL_UFS
    const defs = await getVisibleCustomFields(ctx, "produtos")
    const and: Record<string, unknown>[] = []
    // Campos personalizados: filtro só nos campos que a pessoa vê e que estão marcados como filtro.
    for (const raw of query.campos ?? []) {
        const fieldFilter = decodeFieldFilter(raw)
        const def = fieldFilter ? defs.find((item) => item.chave === fieldFilter.chave && item.usos.filtro) : undefined
        if (!fieldFilter || !def || !isActiveFilter(def, fieldFilter)) throw new DomainError(400, "Filtro de campo personalizado inválido ou indisponível", "INVALID_FIELD_FILTER", { filtro: raw })
        and.push(fieldFilterQuery(fieldFilter))
    }
    const filter: Record<string, unknown> = { ...base, ...(and.length ? { $and: and } : {}) }
    if (query.categoria?.length) filter.categoria = { $in: query.categoria }
    if (query.situacao?.length === 1) filter.ativo = query.situacao[0] === "ativo"
    if (query.ids?.length) filter._id = { $in: query.ids.map((id) => new Types.ObjectId(id)) }
    // ponytail: até 2.000 produtos filtrados e ordenados em memória (o preço da UF é calculado); paginar no servidor se o catálogo passar disso.
    const [rows, categorias, ufs] = await Promise.all([Product.find(filter).sort({ ativo: -1, nome: 1 }).limit(2000).lean() as Promise<IProduct[]>, Product.distinct("categoria", base), Product.distinct("precos.uf", base)])
    const matched = rows.filter((product) => matchesSearch(query.busca ?? "", product.nome, product.sku, product.categoria, product.descricao))
    const summaries = await offerSummaries(ctx, matched, now)
    const withOffer = query.oferta === "vigente" ? matched.filter((product) => summaries.get(String(product._id))?.vigente) : matched
    // Estoque (issue #116): só com `stock.view` e fonte de estoque; o filtro "Estoque" olha a filial escolhida.
    const stock = ctx.can("stock.view")
        ? await branchStock(
              ctx,
              query.estoqueFilial,
              withOffer.map((product) => product._id),
              now,
          )
        : null
    const stockOn = stock?.ativo ? stock : null
    const situacoes = stockOn ? (query.estoque ?? []) : []
    const withStock = situacoes.length ? withOffer.filter((product) => situacoes.some((situacao) => situacao === stockOn!.saldos[String(product._id)]?.situacao)) : withOffer
    // Seletor da campanha (issue #153): estoque nas filiais do segmento, sobre o catálogo inteiro.
    const campanha = query.estoqueFiliais?.length && ctx.can("stock.view") ? await campaignStock(ctx, query.estoqueFiliais, withStock, now) : null
    const filtered = campanha?.saldos && query.comEstoque === "sim" ? withStock.filter((product) => campanha.saldos!.get(String(product._id))?.temEstoque) : withStock
    const dtos = await Promise.all(
        filtered.map(async (product) => {
            const dto: ProductDto = await toDto(product, summaries.get(String(product._id)), defs, uf, now)
            const cell = stockOn?.saldos[String(product._id)]
            if (cell) dto.estoque = cell
            const entry = campanha?.saldos?.get(String(product._id))
            if (entry) dto.estoqueCampanha = { disponivel: entry.disponivel, aviso: entry.aviso }
            return dto
        }),
    )
    const items = dtos.sort(SORTERS[query.ordem ?? "nome"])
    return {
        items,
        total: items.length,
        categorias: (categorias as string[]).filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR")),
        ufs: (ufs as string[]).filter((item) => item && item !== ALL_UFS).sort(),
        estoque: stockOn ? { filialId: stockOn.filialId, filiais: stockOn.filiais } : null,
        estoqueCampanha: campanha ? { erro: campanha.saldos === null } : null,
    }
}

/**
 * Estoque do seletor da campanha. `null` = a empresa não usa estoque. Falha na leitura não derruba a
 * lista de produtos: volta `saldos: null` (a tela mostra o erro com "Tentar de novo") e "Com estoque" não filtra.
 */
async function campaignStock(ctx: CompanyContext, estoqueFiliais: readonly string[], products: readonly IProduct[], now: Date): Promise<{ saldos: Map<string, CampaignStockEntry> | null } | null> {
    try {
        const result = await campaignBranchStock(ctx, estoqueFiliais.includes("todas") ? null : estoqueFiliais, products, now)
        return result.ativo ? { saldos: result.saldos } : null
    } catch (error) {
        loggerFor({ companyId: ctx.companyId }).error({ err: error }, "[produtos] Falha ao ler o estoque do seletor da campanha")
        return { saldos: null }
    }
}

/** Busca leve para os seletores (por texto ou pelos ids já escolhidos). */
export async function listProductOptions(ctx: CompanyContext, query: { busca?: string; ids?: string[] }): Promise<ProductOptionDto[]> {
    await dbConnect()
    const filter: Record<string, unknown> = { companyId: ctx.companyId }
    if (query.ids?.length) filter._id = { $in: query.ids.map((id) => new Types.ObjectId(id)) }
    const rows = (await Product.find(filter).sort({ ativo: -1, nome: 1 }).limit(2000).lean()) as IProduct[]
    const matched = rows.filter((product) => matchesSearch(query.busca ?? "", product.nome, product.sku)).slice(0, 50)
    return Promise.all(
        matched.map(async (product) => ({
            id: String(product._id),
            sku: product.sku,
            nome: product.nome,
            unidade: product.unidade ?? "un",
            preco: basePrice(product.precos),
            precosBase: basePriceTimeline(product.precos),
            precosCondicoes: conditionTimelines(product.precos),
            ativo: product.ativo !== false,
            imagemUrl: await productImageUrl(product.imagem?.key),
        })),
    )
}

export async function findScopedProduct(ctx: CompanyContext, productId: string): Promise<IProduct> {
    if (!Types.ObjectId.isValid(productId)) throw new DomainError(404, "Produto não encontrado")
    await dbConnect()
    const product = (await Product.findOne({
        _id: productId,
        companyId: ctx.companyId,
    }).lean()) as IProduct | null
    if (!product) throw new DomainError(404, "Produto não encontrado")
    return product
}

export async function getProduct(ctx: CompanyContext, productId: string): Promise<ProductDto> {
    const product = await findScopedProduct(ctx, productId)
    const [summaries, defs] = await Promise.all([offerSummaries(ctx, [product]), getVisibleCustomFields(ctx, "produtos")])
    return toDto(product, summaries.get(String(product._id)), defs)
}

const snapshot = (product: Pick<IProduct, "sku" | "nome" | "descricao" | "categoria" | "unidade" | "precos" | "ativo">) => ({
    sku: product.sku,
    nome: product.nome,
    descricao: product.descricao,
    categoria: product.categoria,
    unidade: product.unidade,
    preco: basePrice(product.precos),
    ativo: product.ativo,
})

function changed(before: Record<string, unknown>, after: Record<string, unknown>) {
    const antes: Record<string, unknown> = {}
    const depois: Record<string, unknown> = {}
    for (const key of Object.keys(after)) {
        if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue
        antes[key] = before[key]
        depois[key] = after[key]
    }
    return { antes, depois }
}

async function afterProductMutation(ctx: CompanyContext, productId: string, acao: string) {
    await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, { productId })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ productId, acao }, "[products] Produto alterado")
}

const duplicateSku = (error: unknown) => (error as { code?: number }).code === 11000

export async function createProduct(ctx: CompanyContext, input: ProductData): Promise<ProductDto> {
    await dbConnect()
    const { preco, campos: camposInput, ...fields } = input
    const now = new Date()
    const campos = camposInput ? await prepareCustomFieldValues({ companyId: ctx.companyId, entidade: "produtos", current: null, input: camposInput, lockedSource: null, can: (key) => ctx.can(key) }) : null
    const product = new Product({
        ...fields,
        campos: campos?.depois ?? {},
        sku: input.sku.toUpperCase(),
        // `null` = sem preço (só no inativo): nenhuma linha de preço, diferente de R$ 0,00 = grátis (ZC-35).
        precos: preco === null ? [] : withBasePrice([], preco, now),
        origem: { tipo: "manual", em: now },
        companyId: ctx.companyId,
    })
    product.set("_auditContext", createAuditContext(ctx.auth.authId))
    try {
        await product.save()
    } catch (error) {
        if (duplicateSku(error)) throw fieldDomainError(409, `Já existe um produto com o SKU ${input.sku.toUpperCase()}`, "SKU_TAKEN", "sku")
        throw error
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Produto",
        entidadeId: String(product._id),
        acao: "CRIAR",
        depois: { ...snapshot(product), ...(campos && Object.keys(campos.depois).length ? { campos: campos.depois } : {}) },
    })
    await afterProductMutation(ctx, String(product._id), "CRIAR")
    return getProduct(ctx, String(product._id))
}

export async function updateProduct(ctx: CompanyContext, productId: string, input: ProductData): Promise<ProductDto> {
    const current = await findScopedProduct(ctx, productId)
    const { preco, campos: camposInput, ...fields } = input
    const campos = camposInput
        ? await prepareCustomFieldValues({ companyId: ctx.companyId, entidade: "produtos", current: (current.campos ?? {}) as CustomFieldValues, input: camposInput, lockedSource: null, can: (key) => ctx.can(key) })
        : null
    let updated: IProduct
    try {
        updated = (await Product.findOneAndUpdate(
            { _id: current._id, companyId: ctx.companyId },
            {
                // A origem não muda pela tela (produto importado continua "Importado").
                $set: { ...fields, ...campos?.set, sku: input.sku.toUpperCase(), precos: preco === null ? (current.precos ?? []) : withBasePrice(current.precos, preco) },
                _auditContext: createAuditContext(ctx.auth.authId),
            },
            { returnDocument: "after", runValidators: true },
        ).lean()) as IProduct
    } catch (error) {
        if (duplicateSku(error)) throw fieldDomainError(409, `Já existe um produto com o SKU ${input.sku.toUpperCase()}`, "SKU_TAKEN", "sku")
        throw error
    }
    const { antes, depois } = changed(snapshot(current), snapshot(updated))
    if (campos && Object.keys(campos.depois).length) {
        antes.campos = campos.antes
        depois.campos = campos.depois
    }
    if (Object.keys(depois).length > 0) {
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Produto",
            entidadeId: productId,
            acao: "ATUALIZAR",
            antes,
            depois,
        })
    }
    await afterProductMutation(ctx, productId, "ATUALIZAR")
    return getProduct(ctx, productId)
}

/** Produto em alguma oferta não é excluído (as ofertas e cotações dependem dele): desative. */
export async function removeProduct(ctx: CompanyContext, productId: string): Promise<void> {
    const product = await findScopedProduct(ctx, productId)
    const offers = await Offer.countDocuments({
        companyId: ctx.companyId,
        "itens.productId": product._id,
    })
    if (offers > 0) {
        throw new DomainError(409, `O produto está em ${offers} ${offers === 1 ? "oferta" : "ofertas"} e não pode ser excluído. Desative-o ou tire-o das ofertas.`, "PRODUCT_IN_USE")
    }
    await Product.deleteOne({ _id: product._id, companyId: ctx.companyId })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Produto",
        entidadeId: productId,
        acao: "EXCLUIR",
        antes: snapshot(product),
    })
    await afterProductMutation(ctx, productId, "EXCLUIR")
}

/** Imagem do produto (PNG/JPG/WEBP até 2 MB) no S3, com chave prefixada pela empresa. */
export async function uploadProductImage(ctx: CompanyContext, productId: string, file: File): Promise<ProductDto> {
    const product = await findScopedProduct(ctx, productId)
    const extension = PRODUCT_IMAGE_TYPES[file.type]
    if (!extension) throw new DomainError(400, "Formato não suportado: envie PNG, JPG ou WEBP", "INVALID_IMAGE")
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) throw new DomainError(400, "A imagem deve ter no máximo 2 MB", "INVALID_IMAGE")
    const key = productImageKey(ctx.companyId, productId, extension)
    await uploadFile(key, Buffer.from(await file.arrayBuffer()), file.type)
    await Product.updateOne(
        { _id: product._id, companyId: ctx.companyId },
        {
            $set: {
                imagem: { key, contentType: file.type, atualizadoEm: new Date() },
            },
            _auditContext: createAuditContext(ctx.auth.authId),
        },
    )
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Produto",
        entidadeId: productId,
        acao: "ATUALIZAR",
        antes: { imagem: product.imagem?.key ?? null },
        depois: { imagem: key },
    })
    await afterProductMutation(ctx, productId, "IMAGEM")
    return getProduct(ctx, productId)
}

export async function removeProductImage(ctx: CompanyContext, productId: string): Promise<ProductDto> {
    const product = await findScopedProduct(ctx, productId)
    if (product.imagem) {
        await Product.updateOne(
            { _id: product._id, companyId: ctx.companyId },
            {
                $set: { imagem: null },
                _auditContext: createAuditContext(ctx.auth.authId),
            },
        )
        await recordAudit({
            companyId: ctx.companyId,
            userId: ctx.auth.userId,
            authId: ctx.auth.authId,
            entidade: "Produto",
            entidadeId: productId,
            acao: "ATUALIZAR",
            antes: { imagem: product.imagem.key },
            depois: { imagem: null },
        })
        await afterProductMutation(ctx, productId, "IMAGEM")
    }
    return getProduct(ctx, productId)
}
