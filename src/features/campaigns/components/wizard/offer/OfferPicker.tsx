"use client"

import { AnimatePresence, motion } from "framer-motion"
import { useFormContext, useWatch } from "react-hook-form"
import { CheckCircle2, Lock, Package, Tag } from "lucide-react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { listItem } from "@/components/motion/presets"
import { useOffers } from "@/features/offers/hooks/useOffers"
import { isSelectableOffer } from "@/features/offers/constants"
import type { OfferDto } from "@/features/offers/types"
import { formatVigencia } from "@/features/offers/utils/vigencia"
import { OfferUfPrice } from "@/features/offers/components/shared/OfferUfPrice"
import { periodFromForm, sellableOfferItems, todayBrasilia } from "@/features/offers/pricing"
import { useCompanyBranches } from "@/features/companies/hooks/useCompanyDirectory"
import { cn } from "@/lib/utils"
import type { CampaignData, CampaignInput } from "../../../schemas"
import { campaignPriceUfs } from "../../../utils/offer-price-ufs"
import { CampaignOfferPrices } from "../CampaignOfferPrices"
import { useBranchStock } from "@/features/stock/hooks/useBranchStock"
import { StockWarnings } from "@/features/stock/components/StockWarnings"

const ALL_OFFERS = { busca: "", situacao: [], produto: "", de: "", ate: "" }

function lockReason(offer: OfferDto): string {
    if (offer.situacao === "inativa") return "Oferta inativa: ative-a em Ofertas para usar na campanha."
    if (isSelectableOffer(offer)) return "Nenhum produto com preço maior que R$ 0,00: corrija os preços em Ofertas."
    return "Oferta fora da vigência."
}

interface OfferPickerProps {
    value: string | null
    onChange: (offerId: string) => void
    readOnly: boolean
}

/**
 * Ofertas cadastradas: só as ativas e não encerradas são selecionáveis; inativas aparecem travadas. O preço
 * de cada produto é a faixa nas UFs das filiais do segmento que estão na oferta (ADR 0004); a escolhida
 * mostra o detalhe por UF abaixo.
 */
export function OfferPicker({ value, onChange, readOnly }: OfferPickerProps) {
    const { control } = useFormContext<CampaignInput, unknown, CampaignData>()
    const segmento = useWatch({ control, name: "segmento.filiais" })
    const branches = useCompanyBranches("campaigns")
    const { data, isLoading, isError, refetch } = useOffers(ALL_OFFERS)
    const offers = (data?.items ?? []).filter((offer) => offer.situacao !== "encerrada" || offer.id === value)
    const selected = offers.find((offer) => offer.id === value)
    const today = todayBrasilia()
    const priceUfs = (offer: OfferDto) => (branches.data ? campaignPriceUfs(branches.data, segmento, offer.filiais, offer.ufs).ufs : offer.ufs)
    // Só os produtos com preço final maior que zero entram na campanha (#54); oferta sem nenhum fica travada (#132).
    const sellableItems = (offer: OfferDto) => sellableOfferItems(offer.itens, priceUfs(offer), periodFromForm(offer.vigenciaDias), today)
    const isUsable = (offer: OfferDto) => isSelectableOffer(offer) && sellableItems(offer).length > 0
    // Estoque (issue #116): aviso dos produtos da oferta escolhida sem estoque nas filiais do segmento.
    const filialIds = segmento === "todas" || !segmento ? null : segmento
    const selectedIds = selected ? selected.itens.map((item) => item.productId) : []
    const stock = useBranchStock(selectedIds, filialIds)

    if (isLoading) return <Skeleton shape="rect" className="h-48" />
    if (isError) return <ErrorState title="Não foi possível carregar as ofertas" onRetry={() => void refetch()} />
    if (!offers.length) return <EmptyState icon={Tag} title="Nenhuma oferta ativa" description="Escolha produtos avulsos ou siga sem oferta." />

    return (
        <div className="space-y-2">
            <AnimatePresence initial={false}>
                {selected && !isUsable(selected) && (
                    <motion.p key="inactive" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} role="alert" className="overflow-hidden rounded-md border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-2 text-xs text-warning">
                        {isSelectableOffer(selected) ? "A oferta escolhida não tem produto com preço maior que R$ 0,00." : "A oferta escolhida não está mais ativa."} Escolha outra oferta, produtos avulsos ou siga sem oferta.
                    </motion.p>
                )}
            </AnimatePresence>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2" role="radiogroup" aria-label="Oferta">
                <AnimatePresence initial={false}>
                    {offers.map((offer) => {
                        const sellable = sellableItems(offer)
                        const unpriced = offer.itens.length - sellable.length
                        const selectable = isSelectableOffer(offer) && sellable.length > 0
                        const checked = value === offer.id
                        return (
                            <motion.button
                                key={offer.id}
                                layout="position"
                                variants={listItem}
                                initial="hidden"
                                animate="visible"
                                exit="exit"
                                type="button"
                                role="radio"
                                aria-checked={checked}
                                disabled={readOnly || !selectable}
                                onClick={() => onChange(offer.id)}
                                title={selectable ? undefined : lockReason(offer)}
                                className={cn(
                                    "flex flex-col gap-1 rounded-md border p-3 text-left text-xs transition-colors",
                                    checked ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50",
                                    !selectable && "cursor-not-allowed opacity-60 hover:bg-transparent",
                                )}
                            >
                                <span className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-foreground">{offer.nome}</span>
                                    {checked ? <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> : !selectable && <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />}
                                </span>
                                <span className="text-muted-foreground">
                                    {offer.codigo} · vigência {formatVigencia(offer.vigencia)}
                                </span>
                                <span className="text-muted-foreground">
                                    {offer.filiais === "todas" ? "Todas as filiais" : `${offer.filiais.length} filial(is)`} · {sellable.length} {sellable.length === 1 ? "produto" : "produtos"}
                                    {unpriced > 0 && <span className="text-warning"> · {unpriced} sem preço</span>}
                                </span>
                                {sellable.slice(0, 3).map((item) => (
                                    <span key={item.id} className="flex items-center justify-between gap-2">
                                        <span className="flex min-w-0 items-center gap-1 truncate">
                                            <Package className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
                                            {item.nome}
                                        </span>
                                        <OfferUfPrice
                                            precosBase={item.precosBase}
                                            ufs={branches.data ? campaignPriceUfs(branches.data, segmento, offer.filiais, offer.ufs).ufs : offer.ufs}
                                            linhas={item.linhas}
                                            periodo={periodFromForm(offer.vigenciaDias)}
                                            detail="none"
                                            showChange={false}
                                            className="shrink-0 items-end text-xs"
                                        />
                                    </span>
                                ))}
                                {!selectable && <span className="text-[11px] text-warning">{lockReason(offer)}</span>}
                            </motion.button>
                        )
                    })}
                </AnimatePresence>
            </div>
            {selected && <CampaignOfferPrices offer={selected} segmento={segmento} />}
            <StockWarnings productIds={selectedIds} stock={stock} />
        </div>
    )
}
