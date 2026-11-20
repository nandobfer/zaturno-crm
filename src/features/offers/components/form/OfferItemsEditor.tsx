"use client"

import { useMemo } from "react"
import { useFieldArray, useFormContext, useWatch } from "react-hook-form"
import { AnimatePresence, motion } from "framer-motion"
import { PackageOpen } from "lucide-react"
import { useOfferConditions } from "../../hooks/useOfferConditions"
import { useOfferUfs } from "../../hooks/useOfferUfs"
import { linesFromDiscount } from "../../lines"
import { offerUfPrices, periodFromForm, todayBrasilia } from "../../pricing"
import type { OfferData } from "../../schemas"
import type { ProductOptionDto } from "@/features/products/hooks/useProducts"
import { DEFAULT_DISCOUNT } from "../shared/DiscountField"
import { brl } from "../shared/PriceTag"
import { ProductPicker } from "./ProductPicker"
import { OfferItemRow } from "./OfferItemRow"
import { FieldMessage } from "@/components/crm/field"
import { useBranchStock } from "@/features/stock/hooks/useBranchStock"
import { StockWarnings } from "@/features/stock/components/StockWarnings"

/** Dados do produto para exibir a linha (o formulário guarda só `productId` + linhas de preço). */
export type ItemProductInfo = Pick<ProductOptionDto, "id" | "sku" | "nome" | "unidade" | "preco" | "precosBase" | "precosCondicoes" | "ativo" | "imagemUrl">

interface OfferItemsEditorProps {
    products: Record<string, ItemProductInfo>
    onProductAdded: (product: ItemProductInfo) => void
    disabled?: boolean
}

/**
 * Produtos da oferta (tela de ofertas): todos os itens (`OfferItemRow`), cada um com o preço final ao
 * vivo nas UFs das filiais escolhidas (faixa e detalhe por UF quando varia) e, quando precisa, preços
 * por UF e por condição de pagamento (#267). Linhas entram e saem animadas. Com estoque (issue #116):
 * selo e aviso dos produtos sem estoque ou com estoque baixo nas filiais da oferta (não bloqueia).
 */
export function OfferItemsEditor({ products, onProductAdded, disabled }: OfferItemsEditorProps) {
    const {
        control,
        formState: { errors },
    } = useFormContext<OfferData>()
    const { fields, append, remove } = useFieldArray({
        control,
        name: "itens",
        keyName: "key",
    })
    const itens = useWatch({ control, name: "itens" }) ?? []
    const filiais = useWatch({ control, name: "filiais" })
    const ufs = useOfferUfs(filiais)
    const { conditions, rotulos } = useOfferConditions()
    const filialIds = useMemo(() => (filiais === "todas" || !filiais ? null : filiais), [filiais])
    const productKey = itens.map((item) => item.productId).join(",")
    const productIds = useMemo(() => (productKey ? productKey.split(",") : []), [productKey])
    const stock = useBranchStock(productIds, filialIds)
    const vigencia = useWatch({ control, name: "vigencia" })
    const periodo = periodFromForm(vigencia)
    const today = todayBrasilia()
    const selected = new Set(itens.map((item) => item.productId))
    // "Comprando 1 de cada" pelo menor preço das UFs da oferta (o "a partir de").
    const total = itens.reduce(
        (sum, item) => {
            const product = products[item.productId]
            const lowest = product && ufs ? offerUfPrices(product.precosBase, ufs, item.linhas ?? [], periodo, today)[0] : undefined
            if (!lowest || lowest.precoCheio === null || lowest.preco === null || Number.isNaN(lowest.preco)) return sum
            return { cheio: sum.cheio + lowest.precoCheio, final: sum.final + lowest.preco }
        },
        { cheio: 0, final: 0 },
    )
    const varies =
        ufs !== null &&
        itens.some((item) => {
            const product = products[item.productId]
            return product ? new Set(offerUfPrices(product.precosBase, ufs, item.linhas ?? [], periodo, today).map((price) => price.precoCheio)).size > 1 : false
        })

    return (
        <section className="space-y-4 rounded-md border bg-card p-6 shadow-sm">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="text-base font-semibold">Produtos e descontos</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        O preço final é calculado sobre o preço de cada produto nas UFs das filiais da oferta, no dia em que ela começa (ou hoje). No ícone de localização do produto, ele pode ter um preço para cada UF e os valores das parcelas; cada valor vale contra a tabela da UF em toda a vigência. &quot;Preço por UF&quot;, abaixo do produto, mostra o resultado em cada UF.
                    </p>
                </div>
                {!disabled && (
                    <ProductPicker
                        selected={selected}
                        onPick={(product) => {
                            onProductAdded(product)
                            append({ productId: product.id, linhas: linesFromDiscount(DEFAULT_DISCOUNT) })
                        }}
                    />
                )}
            </header>

            {fields.length === 0 ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center gap-2 rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
                    <PackageOpen className="h-6 w-6" aria-hidden />
                    Nenhum produto na oferta. Use &quot;Adicionar produto&quot;.
                </motion.div>
            ) : (
                <ul className="space-y-2">
                    <AnimatePresence initial={false}>
                        {fields.map((field, index) => (
                            <OfferItemRow
                                // O produto (único na oferta), não o `field.key`: o `form.reset` ao salvar gera
                                // chaves novas e todos os cards sairiam e entrariam de novo, pulando na tela.
                                key={field.productId}
                                index={index}
                                product={products[field.productId]}
                                ufs={ufs}
                                periodo={periodo}
                                conditions={conditions}
                                rotulos={rotulos}
                                stockWarning={stock.warning(field.productId)}
                                disabled={disabled}
                                onRemove={() => remove(index)}
                            />
                        ))}
                    </AnimatePresence>
                </ul>
            )}
            <StockWarnings productIds={productIds} stock={stock} />
            <FieldMessage message={errors.itens?.message ?? errors.itens?.root?.message} />
            {fields.length > 1 && total.cheio > 0 && (
                <p className="text-right text-xs text-muted-foreground">
                    Comprando 1 de cada{varies ? ", a partir de" : ""}: <span className="line-through">{brl(total.cheio)}</span> por <strong className="font-mono text-foreground">{brl(total.final)}</strong>
                </p>
            )}
        </section>
    )
}
