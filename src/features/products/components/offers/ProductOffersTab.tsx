"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Lock, Tag } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Card } from "@/components/zaturno/card"
import { ConfirmDialog } from "@/components/zaturno/confirm-dialog"
import { Skeleton } from "@/components/zaturno/skeleton"
import { listContainer } from "@/components/motion/presets"
import { EmptyState } from "@/components/feedback/EmptyState"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { useProductOffers, useRemoveProductFromOffer } from "@/features/offers/hooks/useProductOffers"
import { useOfferConditions } from "@/features/offers/hooks/useOfferConditions"
import type { ProductOfferDto } from "@/features/offers/types"
import type { ProductDto } from "../../types"
import { ProductDiscountDialog } from "./ProductDiscountDialog"
import { ProductNewOfferDialog } from "./ProductNewOfferDialog"
import { ProductOfferRow } from "./ProductOfferRow"

/**
 * Aba "Ofertas" do produto: as ofertas que contêm o produto, cada uma com o preço e o desconto
 * DELE. Daqui: nova oferta com o produto, incluir em oferta existente, mudar o desconto e tirar da
 * oferta. Período, filiais e os outros produtos só mudam na tela da oferta ("Abrir oferta").
 */
export function ProductOffersTab({ product }: { product: ProductDto }) {
    const { can } = usePermissions()
    const canView = can("offers.view")
    const canEdit = can("offers.edit")
    const offers = useProductOffers(product.id, canView)
    const { rotulos } = useOfferConditions(canView)
    const remove = useRemoveProductFromOffer(product.id)
    const [creating, setCreating] = useState(false)
    const [discount, setDiscount] = useState<{
        mode: "add" | "edit"
        offer: ProductOfferDto | null
    } | null>(null)
    const [removing, setRemoving] = useState<ProductOfferDto | null>(null)

    if (!canView) return <EmptyState icon={Lock} title="Sem acesso às ofertas" description="Você não tem permissão para ver ofertas." />

    const rows = offers.data ?? []
    const actions = canEdit && (
        <div className="flex flex-wrap items-center gap-2">
            <Button iconBefore="plus" onClick={() => setDiscount({ mode: "add", offer: null })} disabled={!product.ativo} title={product.ativo ? undefined : "Produto inativo não entra em ofertas"}>
                Adicionar a oferta existente
            </Button>
            <Button appearance="primary" iconBefore="plus" onClick={() => setCreating(true)} disabled={!product.ativo} title={product.ativo ? undefined : "Produto inativo não entra em ofertas"}>
                Nova oferta
            </Button>
        </div>
    )

    return (
        <Card
            title="Ofertas deste produto"
            description="Aqui você vê e muda só o preço deste produto em cada oferta. Período, filiais e outros produtos ficam na tela da oferta."
            actions={actions}
        >

            {offers.isLoading ? (
                <div className="space-y-2" aria-busy="true">
                    {Array.from({ length: 3 }, (_, index) => (
                        <Skeleton key={index} shape="rect" className="h-20" />
                    ))}
                </div>
            ) : offers.isError ? (
                <ErrorState title="Não foi possível carregar as ofertas" onRetry={() => void offers.refetch()} />
            ) : rows.length === 0 ? (
                <EmptyState
                    icon={Tag}
                    title="Este produto ainda não está em nenhuma oferta"
                    description={canEdit ? "Crie uma oferta com ele ou inclua-o numa oferta existente." : "Quando o produto entrar numa oferta, ela aparece aqui."}
                    actionLabel={canEdit && product.ativo ? "Nova oferta" : undefined}
                    onAction={() => setCreating(true)}
                />
            ) : (
                <motion.ul variants={listContainer} initial="hidden" animate="visible" className="space-y-2">
                    <AnimatePresence initial={false}>
                        {rows.map((offer) => (
                            <ProductOfferRow key={offer.id} offer={offer} canEdit={canEdit} rotulos={rotulos} onEditDiscount={(item) => setDiscount({ mode: "edit", offer: item })} onRemove={setRemoving} />
                        ))}
                    </AnimatePresence>
                </motion.ul>
            )}

            {canEdit && (
                <>
                    <ProductNewOfferDialog product={product} open={creating} onOpenChange={setCreating} />
                    <ProductDiscountDialog product={product} mode={discount?.mode ?? null} offer={discount?.offer} onOpenChange={(open) => !open && setDiscount(null)} />
                    <ConfirmDialog
                        open={Boolean(removing)}
                        onOpenChange={(open) => !open && setRemoving(null)}
                        title="Tirar o produto da oferta?"
                        description={
                            <>
                                {product.nome} sai de “{removing?.nome}”.{" "}
                                {removing && removing.outrosProdutos > 0 ? "Os outros produtos continuam na oferta." : "A oferta fica sem produtos até você incluir outros."}
                            </>
                        }
                        confirmLabel="Tirar da oferta"
                        onConfirm={() => {
                            if (removing) remove.mutate(removing.id)
                        }}
                    />
                </>
            )}
        </Card>
    )
}
