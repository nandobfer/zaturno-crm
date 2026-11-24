import { dbConnect } from "@/lib/db"
import { Product, type IProduct } from "@/lib/db/models/Product"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { brasiliaDay, brasiliaDayStart } from "@/features/offers/constants"
import { PRODUCTS_EVENT } from "../constants"
import { ALL_UFS, BASE_CONDITION, withPriceEntry, type ProductPriceEntry } from "../pricing"
import { priceValuesRule } from "../price-rules"
import type { ProductPriceData } from "../schemas"
import type { ProductDto } from "../types"
import { publishCatalogEvent } from "./catalog-events"
import { listPaymentConditions } from "./payment-condition-service"
import { findScopedProduct, getProduct } from "./product-service"

/**
 * Preços por UF do produto (aba Preços). Cada gravação é uma linha UF + dia de início
 * (≥ hoje em Brasília: o passado é histórico e as cotações já congelaram o preço). Mesma UF e dia
 * substitui; outro dia entra no histórico ou fica agendado. Só condições ativas da empresa.
 */

const label = (uf: string) => (uf === ALL_UFS ? "Todas as UFs" : uf)

async function save(ctx: CompanyContext, product: IProduct, precos: ProductPriceEntry[], audit: { antes: unknown; depois: unknown }, motivo: string): Promise<ProductDto> {
    await Product.updateOne({ _id: product._id, companyId: ctx.companyId }, { $set: { precos }, _auditContext: createAuditContext(ctx.auth.authId) })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Produto",
        entidadeId: String(product._id),
        acao: "ATUALIZAR",
        antes: { precos: audit.antes },
        depois: { precos: audit.depois },
    })
    await publishCatalogEvent(ctx.companyId, PRODUCTS_EVENT, { productId: String(product._id) })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ productId: String(product._id), motivo }, "[products] Preços por UF alterados")
    return getProduct(ctx, String(product._id))
}

export async function setProductPrice(ctx: CompanyContext, productId: string, input: ProductPriceData, now = new Date()): Promise<ProductDto> {
    await dbConnect()
    const product = await findScopedProduct(ctx, productId)
    if (input.vigenteDesde < brasiliaDay(now)) throw new DomainError(422, "A data de início não pode ser passada: o preço antigo já foi usado em cotações", "PRICE_DATE_IN_PAST", { campo: "vigenteDesde" })
    const conditions = (await listPaymentConditions(ctx.companyId)).filter((item) => !item.arquivado)
    const known = new Set(conditions.map((item) => item.chave))
    const unknown = Object.keys(input.valores).filter((chave) => !known.has(chave))
    if (unknown.length) throw new DomainError(422, `Condição de pagamento inexistente ou arquivada: ${unknown.join(", ")}`, "UNKNOWN_PAYMENT_CONDITION", { campos: unknown })
    if (typeof input.valores[BASE_CONDITION] !== "number") throw new DomainError(422, "Informe o preço à vista", "VALIDATION_ERROR", { campo: BASE_CONDITION })
    // À vista 0 = grátis (ZC-35); produto ativo: as demais condições > 0 (vazio = sem preço); inativo: 0 nas demais sai (#54).
    const rule = priceValuesRule(input.valores, product.ativo !== false)
    if ("erro" in rule) throw new DomainError(422, rule.erro, "PRICE_NOT_POSITIVE", { campo: rule.chave })
    const valores = rule.valores

    const vigenteDesde = brasiliaDayStart(input.vigenteDesde)
    const before = (product.precos ?? []).find((item) => item.uf === input.uf && new Date(item.vigenteDesde).getTime() === vigenteDesde.getTime())
    const precos = withPriceEntry(product.precos, { uf: input.uf, vigenteDesde, valores })
    return save(
        ctx,
        product,
        precos,
        { antes: before ? { uf: input.uf, desde: input.vigenteDesde, valores: before.valores } : null, depois: { uf: input.uf, desde: input.vigenteDesde, valores } },
        `${label(input.uf)} a partir de ${input.vigenteDesde}`,
    )
}

/**
 * Com `vigenteDesde`: cancela um preço AGENDADO (o vigente e o histórico não se apagam — grave um
 * novo). Sem: tira a UF inteira (passa a valer "Todas as UFs"); "Todas as UFs" não sai.
 */
export async function removeProductPrice(ctx: CompanyContext, productId: string, input: { uf: string; vigenteDesde?: string }, now = new Date()): Promise<ProductDto> {
    await dbConnect()
    const product = await findScopedProduct(ctx, productId)
    const precos = product.precos ?? []
    if (input.vigenteDesde) {
        const desde = brasiliaDayStart(input.vigenteDesde).getTime()
        const entry = precos.find((item) => item.uf === input.uf && new Date(item.vigenteDesde).getTime() === desde)
        if (!entry) throw new DomainError(404, "Preço não encontrado", "NOT_FOUND")
        if (desde <= now.getTime()) throw new DomainError(422, "Só preço agendado pode ser cancelado: para mudar o vigente, grave um novo preço", "PRICE_ALREADY_EFFECTIVE")
        return save(ctx, product, precos.filter((item) => item !== entry), { antes: { uf: input.uf, desde: input.vigenteDesde, valores: entry.valores }, depois: null }, `cancelado ${label(input.uf)} ${input.vigenteDesde}`)
    }
    if (input.uf === ALL_UFS) throw new DomainError(422, "O preço de Todas as UFs é o padrão do produto e não pode ser removido", "BASE_PRICE_REQUIRED")
    const removed = precos.filter((item) => item.uf === input.uf)
    if (removed.length === 0) throw new DomainError(404, "Preço não encontrado", "NOT_FOUND")
    return save(ctx, product, precos.filter((item) => item.uf !== input.uf), { antes: { uf: input.uf, linhas: removed.length }, depois: null }, `removida ${input.uf}`)
}
