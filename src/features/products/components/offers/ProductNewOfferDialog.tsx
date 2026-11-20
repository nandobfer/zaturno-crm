"use client"

import { useEffect } from "react"
import { Controller, FormProvider, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { addDays } from "date-fns"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { DEFAULT_DISCOUNT } from "@/features/offers/components/shared/DiscountField"
import { OfferLinesEditor } from "@/features/offers/components/shared/OfferLinesEditor"
import { useOfferConditions } from "@/features/offers/hooks/useOfferConditions"
import { linesFromDiscount } from "@/features/offers/lines"
import { OfferHeaderFields } from "@/features/offers/components/shared/OfferHeaderFields"
import { brasiliaDay } from "@/features/offers/constants"
import { useCreateProductOffer } from "@/features/offers/hooks/useProductOffers"
import { useOfferUfs } from "@/features/offers/hooks/useOfferUfs"
import { periodFromForm } from "@/features/offers/pricing"
import { DEFAULT_OFFER_HEADER, productOfferCreateSchema, type ProductOfferCreateData } from "@/features/offers/schemas"
import type { ProductDto } from "../../types"

const FORM_ID = "product-new-offer-form"

const defaults = (product: ProductDto): ProductOfferCreateData => {
    const today = new Date()
    return {
        ...DEFAULT_OFFER_HEADER,
        nome: `Oferta ${product.nome}`.slice(0, 160),
        vigencia: {
            inicio: brasiliaDay(today),
            fim: brasiliaDay(addDays(today, 30)),
            indeterminada: false,
        },
        linhas: linesFromDiscount(DEFAULT_DISCOUNT),
    }
}

/** "Nova oferta" pela tela do produto: cabeçalho da oferta + o desconto deste produto. */
export function ProductNewOfferDialog({ product, open, onOpenChange }: { product: ProductDto; open: boolean; onOpenChange: (open: boolean) => void }) {
    const create = useCreateProductOffer(product.id)
    const form = useForm<ProductOfferCreateData>({
        resolver: zodResolver(productOfferCreateSchema),
        defaultValues: defaults(product),
        mode: "onChange",
    })

    // Desconto conferido contra o menor preço das UFs das filiais escolhidas na vigência escolhida.
    const ufs = useOfferUfs(useWatch({ control: form.control, name: "filiais" }))
    const periodo = periodFromForm(useWatch({ control: form.control, name: "vigencia" }))
    const { conditions, rotulos } = useOfferConditions(open)

    useEffect(() => {
        if (open) form.reset(defaults(product))
    }, [open, product, form])

    const submit = form.handleSubmit((data) => create.mutate(data, { onSuccess: () => onOpenChange(false) }))

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={`Nova oferta com ${product.nome}`}
            description="A oferta nasce com este produto. Outros produtos podem ser incluídos depois, na tela da oferta."
            className="max-w-3xl"
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)} disabled={create.isPending}>
                        Cancelar
                    </Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={create.isPending}>
                        Criar oferta
                    </Button>
                </>
            }
        >
            <FormProvider {...form}>
                <form id={FORM_ID} onSubmit={submit} className="space-y-6 py-2" noValidate>
                    <section className="space-y-2">
                        <h3 className="text-sm font-semibold">Preço de {product.nome} na oferta</h3>
                        <Controller
                            control={form.control}
                            name="linhas"
                            render={({ field, fieldState }) => (
                                <>
                                    <OfferLinesEditor value={field.value} onChange={field.onChange} product={product} ufs={ufs} periodo={periodo} conditions={conditions} rotulos={rotulos} disabled={create.isPending} />
                                    {fieldState.error?.message && <p className="text-body-small text-danger">{fieldState.error.message}</p>}
                                </>
                            )}
                        />
                    </section>
                    <OfferHeaderFields disabled={create.isPending} idPrefix="product-offer" />
                </form>
            </FormProvider>
        </Modal>
    )
}
