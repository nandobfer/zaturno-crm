import { zodResolver } from "@hookform/resolvers/zod"
import type { FieldErrors, Resolver } from "react-hook-form"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { toFormValue } from "@/features/custom-fields/components/client/CustomFieldControl"
import type { CustomFieldDto } from "@/features/custom-fields/types"
import { ALL_UFS } from "../../pricing"
import { DEFAULT_PRODUCT, productInputSchema, type ProductData } from "../../schemas"
import type { ProductDto } from "../../types"

export interface ProductFormContext {
    /** Campos personalizados ativos do produto (obrigatórios exigidos na tela). */
    campos: CustomFieldDto[]
}

/**
 * Valores do formulário: o preço pode ficar vazio (`null` = sem preço), diferente de R$ 0,00 (grátis,
 * ZC-35). Vazio só é recusado ("Informe o preço") no produto ativo; no inativo segue como R$ 0,00, como
 * antes. Produto novo começa em R$ 0,00 (decisão do dono).
 */
export type ProductFormValues = Omit<ProductData, "preco"> & { preco: number | null }

const base = zodResolver(productInputSchema) as unknown as Resolver<ProductFormValues, ProductFormContext, ProductData>

/** Schema do produto + os campos personalizados da empresa (mesma regra do formulário de cliente). */
export const productFormResolver: Resolver<ProductFormValues, ProductFormContext, ProductData> = async (values, context, options) => {
    const result = await base(values.preco === null && !values.ativo ? { ...values, preco: 0 } : values, context, options)
    const defs = context?.campos ?? []
    if (!defs.length) return result
    const parsed = buildCustomFieldValuesSchema(defs, { exigirObrigatorios: true }).safeParse(values.campos ?? {})
    if (parsed.success) return Object.keys(result.errors).length ? result : { values: { ...(result.values as ProductData), campos: parsed.data }, errors: {} }
    const errors: FieldErrors<ProductFormValues> = {
        ...result.errors,
        campos: Object.fromEntries(Object.entries(customFieldIssues(parsed.error)).map(([chave, message]) => [chave, { type: "custom", message }])) as never,
    }
    return { values: {}, errors }
}

/** Preço salvo para o formulário: `precoUf.valor` (Todas as UFs) distingue sem preço (`null`) de grátis (0); `preco` é 0 nos dois. */
const storedPrice = (product: ProductDto): number | null => (product.precoUf?.uf === ALL_UFS ? product.precoUf.valor : product.preco)

export const toProductForm = (product: ProductDto | null, defs: CustomFieldDto[]): ProductFormValues => ({
    ...(product
        ? { sku: product.sku, nome: product.nome, descricao: product.descricao, categoria: product.categoria, unidade: product.unidade, preco: storedPrice(product), ativo: product.ativo }
        : DEFAULT_PRODUCT),
    campos: Object.fromEntries(defs.map((def) => [def.chave, toFormValue(def, product?.campos[def.chave])])),
})
