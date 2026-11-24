import { zodResolver } from "@hookform/resolvers/zod"
import type { Resolver } from "react-hook-form"
import { priceValuesRule } from "../../price-rules"
import { productPriceInputSchema, type ProductPriceData, type ProductPriceInput } from "../../schemas"

/**
 * Schema da API + a regra de preço do produto (`priceValuesRule`, a mesma do servidor): à vista 0 =
 * grátis; produto ativo com 0 em outra condição marca o erro no campo dela; vazio = sem preço nessa condição.
 */
export function priceEntryResolver(ativo: boolean): Resolver<ProductPriceInput, unknown, ProductPriceData> {
    const base = zodResolver(productPriceInputSchema) as Resolver<ProductPriceInput, unknown, ProductPriceData>
    return async (values, context, options) => {
        const result = await base(values, context, options)
        const rule = priceValuesRule(values.valores ?? {}, ativo)
        if ("erro" in rule) {
            const valores = { ...((result.errors.valores as Record<string, unknown> | undefined) ?? {}), [rule.chave]: { type: "custom", message: rule.erro } }
            return { values: {}, errors: { ...result.errors, valores: valores as never } }
        }
        if (Object.keys(result.errors).length) return result
        return { values: { ...(result.values as ProductPriceData), valores: rule.valores }, errors: {} }
    }
}
