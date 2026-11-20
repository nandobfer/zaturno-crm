"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/zaturno/button"
import { ErrorMessage, Label } from "@/components/zaturno/field"
import { Modal, footerClasses } from "@/components/zaturno/modal"
import { Combobox } from "@/components/crm/combobox"
import { cn } from "@/lib/zaturno/utils"
import { DEFAULT_DISCOUNT } from "@/features/offers/components/shared/DiscountField"
import { linesErrors, OfferLinesEditor } from "@/features/offers/components/shared/OfferLinesEditor"
import { useOfferConditions } from "@/features/offers/hooks/useOfferConditions"
import { linesFromDiscount, type OfferLine } from "@/features/offers/lines"
import { OFFER_SITUATION_LABEL } from "@/features/offers/constants"
import { periodFromDates } from "@/features/offers/pricing"
import { useOffers } from "@/features/offers/hooks/useOffers"
import { useAddProductToOffer, useUpdateProductDiscount } from "@/features/offers/hooks/useProductOffers"
import { offerLinesSchema } from "@/features/offers/schemas"
import type { ProductOfferDto } from "@/features/offers/types"
import type { ProductDto } from "../../types"
import { formatVigencia } from "@/features/offers/utils/vigencia"

const OPEN_OFFERS = {
    busca: "",
    situacao: ["vigente" as const, "agendada" as const, "inativa" as const],
    produto: "",
    de: "",
    ate: "",
}

interface ProductDiscountDialogProps {
    product: ProductDto
    /** `edit`: desconto deste produto numa oferta; `add`: incluir o produto numa oferta existente. */
    mode: "add" | "edit" | null
    offer?: ProductOfferDto | null
    onOpenChange: (open: boolean) => void
}

/**
 * Desconto DESTE produto numa oferta — editar o atual ou incluir o produto numa oferta existente
 * (só ofertas não encerradas, sem o produto e fora de campanha em andamento).
 */
export function ProductDiscountDialog({ product, mode, offer, onOpenChange }: ProductDiscountDialogProps) {
    // O último modo segura título e corpo enquanto o Modal anima a saída. O corpo é montado a cada abertura (sem reset em efeito).
    const [lastMode, setLastMode] = useState(mode)
    if (mode !== null && mode !== lastMode) setLastMode(mode)
    const shown = mode ?? lastMode
    return (
        <Modal
            open={mode !== null}
            onOpenChange={onOpenChange}
            title={shown === "edit" ? "Desconto do produto na oferta" : "Adicionar a uma oferta existente"}
            description={
                shown === "edit" && offer
                    ? `${offer.nome} (${offer.codigo}). Só o preço deste produto muda; os demais itens ficam na tela da oferta.`
                    : `Escolha a oferta e o desconto de ${product.nome}.`
            }
            className="max-w-3xl"
        >
            {shown && <DiscountDialogBody key={`${shown}-${offer?.id ?? ""}`} product={product} mode={shown} offer={offer ?? null} onOpenChange={onOpenChange} />}
        </Modal>
    )
}

function DiscountDialogBody({ product, mode, offer, onOpenChange }: { product: ProductDto; mode: "add" | "edit"; offer: ProductOfferDto | null; onOpenChange: (open: boolean) => void }) {
    const [offerId, setOfferId] = useState("")
    const [linhas, setLinhas] = useState<OfferLine[]>(mode === "edit" && offer ? offer.item.linhas : linesFromDiscount(DEFAULT_DISCOUNT))
    const { conditions, rotulos } = useOfferConditions()
    const [touched, setTouched] = useState(false)
    const offers = useOffers(OPEN_OFFERS, mode === "add")
    const add = useAddProductToOffer(product.id)
    const update = useUpdateProductDiscount(product.id)

    const options = useMemo(
        () =>
            (offers.data?.items ?? [])
                .filter((item) => !item.travada && !item.itens.some((line) => line.productId === product.id))
                .map((item) => ({
                    value: item.id,
                    label: `${item.codigo} · ${item.nome}`,
                    description: `${OFFER_SITUATION_LABEL[item.situacao]} · ${formatVigencia(item.vigencia)} · ${item.itens.length} ${item.itens.length === 1 ? "produto" : "produtos"}`,
                })),
        [offers.data, product.id],
    )

    // UFs das filiais e vigência da oferta (a escolhida, ao incluir): o desconto vale contra o menor preço delas no período.
    const target = mode === "edit" ? offer : (offers.data?.items.find((item) => item.id === offerId) ?? null)
    const periodo = target ? periodFromDates(target.vigencia) : periodFromDates({ inicio: new Date(), fim: null })
    const parsed = offerLinesSchema.safeParse(linhas)
    const problem = !parsed.success ? parsed.error.issues[0]?.message : target ? linesErrors(linhas, product, target.ufs, periodo, rotulos).find(Boolean) : null
    const pending = add.isPending || update.isPending
    const canSubmit = !problem && (mode === "edit" || Boolean(offerId)) && !pending

    const submit = () => {
        setTouched(true)
        if (!canSubmit) return
        const done = { onSuccess: () => onOpenChange(false) }
        if (mode === "edit" && offer) {
            // Otimista: a lista já mostra o preço novo; o diálogo fecha na hora.
            update.mutate({ offerId: offer.id, linhas })
            onOpenChange(false)
        } else add.mutate({ offerId, linhas }, done)
    }

    return (
        <>
            <div className="space-y-4 py-2">
                {mode === "add" && (
                    <div className="flex flex-col gap-050">
                        <Label>Oferta</Label>
                        <Combobox
                            options={options}
                            value={offerId}
                            onValueChange={setOfferId}
                            placeholder={offers.isLoading ? "Carregando ofertas..." : "Escolha a oferta"}
                            searchPlaceholder="Buscar oferta..."
                            emptyText="Nenhuma oferta disponível (vigente, agendada ou inativa, sem este produto)."
                            className="w-full"
                        />
                        {touched && !offerId && <ErrorMessage>Escolha a oferta</ErrorMessage>}
                    </div>
                )}
                <OfferLinesEditor value={linhas} onChange={setLinhas} product={product} ufs={target ? target.ufs : null} periodo={periodo} conditions={conditions} rotulos={rotulos} disabled={pending} />
                {touched && !parsed.success && <ErrorMessage>{problem}</ErrorMessage>}
            </div>
            {/* Rodapé no corpo: as ações dependem do estado do formulário, que vive aqui. */}
            <div className={cn(footerClasses, "-mx-300 border-t border-default")}>
                <Button onClick={() => onOpenChange(false)} disabled={pending}>
                    Cancelar
                </Button>
                <Button appearance="primary" onClick={submit} isLoading={pending} disabled={!pending && touched && !canSubmit}>
                    {mode === "edit" ? "Salvar desconto" : "Adicionar à oferta"}
                </Button>
            </div>
        </>
    )
}
