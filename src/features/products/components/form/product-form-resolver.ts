import { zodResolver } from "@hookform/resolvers/zod"
import type { FieldErrors, Resolver } from "react-hook-form"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { toFormValue } from "@/features/custom-fields/components/client/CustomFieldControl"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { DEFAULT_PRODUCT, productInputSchema, type ProductData } from "../../schemas"
import type { ProductDto } from "../../types"

export interface ProductFormContext {
    /** Campos personalizados ativos do produto (obrigatórios exigidos na tela). */
    campos: CustomFieldDto[]
}

const base = zodResolver(productInputSchema) as Resolver<ProductData, ProductFormContext, ProductData>

/** Schema do produto + os campos personalizados da empresa (mesma regra do formulário de cliente). */
export const productFormResolver: Resolver<ProductData, ProductFormContext, ProductData> = async (values, context, options) => {
    const result = await base(values, context, options)
    const defs = context?.campos ?? []
    if (!defs.length) return result
    const parsed = buildCustomFieldValuesSchema(defs, { exigirObrigatorios: true }).safeParse(values.campos ?? {})
    if (parsed.success) return Object.keys(result.errors).length ? result : { values: { ...(result.values as ProductData), campos: parsed.data }, errors: {} }
    const errors: FieldErrors<ProductData> = {
        ...result.errors,
        campos: Object.fromEntries(Object.entries(customFieldIssues(parsed.error)).map(([chave, message]) => [chave, { type: "custom", message }])) as never,
    }
    return { values: {}, errors }
}

export const toProductForm = (product: ProductDto | null, defs: CustomFieldDto[]): ProductData => ({
    ...(product
        ? { sku: product.sku, nome: product.nome, descricao: product.descricao, categoria: product.categoria, unidade: product.unidade, preco: product.preco, ativo: product.ativo }
        : DEFAULT_PRODUCT),
    campos: Object.fromEntries(defs.map((def) => [def.chave, toFormValue(def, product?.campos[def.chave])])),
})
