"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { CalendarRange, ExternalLink, Lock, Pencil, PackagePlus, Trash2 } from "lucide-react"
import { IconAction } from "@/components/crm/icon-action"
import { listItem } from "@/components/motion/presets"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { OfferSituationPill } from "@/features/offers/components/shared/OfferSituationPill"
import { OfferUfPrice } from "@/features/offers/components/shared/OfferUfPrice"
import { periodFromDates } from "@/features/offers/pricing"
import type { ProductOfferDto } from "@/features/offers/types"
import { formatVigencia } from "@/features/offers/utils/vigencia"
import { linesSummary } from "@/features/offers/utils/lines-label"

interface ProductOfferRowProps {
    offer: ProductOfferDto
    canEdit: boolean
    onEditDiscount: (offer: ProductOfferDto) => void
    onRemove: (offer: ProductOfferDto) => void
    /** Nome das condições de pagamento pela chave (resumo das parcelas). */
    rotulos?: Readonly<Record<string, string>>
}

/** Uma oferta vista pelo produto: cabeçalho resumido e SÓ o preço/desconto deste produto. */
export function ProductOfferRow({ offer, canEdit, onEditDiscount, onRemove, rotulos = {} }: ProductOfferRowProps) {
    const slug = useCompanySlug()
    const editable = canEdit && !offer.travada && offer.situacao !== "encerrada"
    return (
        <motion.li
            layout="position"
            variants={listItem}
            initial="hidden"
            animate="visible"
            exit="exit"
            className={cn("flex flex-wrap items-center gap-4 rounded-md border bg-card p-4", offer.situacao === "encerrada" && "opacity-70")}
        >
            <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                    <OfferSituationPill situacao={offer.situacao} />
                    <span className="font-mono text-[11px] text-muted-foreground">{offer.codigo}</span>
                    {offer.travada && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-warning" title="Divulgada por campanha em andamento: preços travados">
                            <Lock className="h-3 w-3" aria-hidden /> Em campanha
                        </span>
                    )}
                </div>
                <Link href={`/${slug}/ofertas/${offer.id}`} className="group inline-flex max-w-full items-center gap-1.5 text-sm font-semibold hover:underline">
                    <span className="truncate">{offer.nome}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </Link>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                        <CalendarRange className="h-3.5 w-3.5" aria-hidden />
                        {formatVigencia(offer.vigencia)}
                    </span>
                    <span>{offer.filiais === "todas" ? "Todas as filiais" : `${offer.filiais.length} ${offer.filiais.length === 1 ? "filial" : "filiais"}`}</span>
                    {offer.outrosProdutos > 0 && (
                        <span className="inline-flex items-center gap-1">
                            <PackagePlus className="h-3.5 w-3.5" aria-hidden />+ {offer.outrosProdutos} {offer.outrosProdutos === 1 ? "outro produto" : "outros produtos"}
                        </span>
                    )}
                </p>
            </div>
            <div className="text-right">
                <OfferUfPrice precosBase={offer.item.precosBase} ufs={offer.ufs} linhas={offer.item.linhas} periodo={periodFromDates(offer.vigencia)} unidade={offer.item.unidade} />
                <p className="max-w-[22rem] truncate text-xs text-muted-foreground" title={linesSummary(offer.item.linhas, rotulos)}>
                    {linesSummary(offer.item.linhas, rotulos)}
                </p>
            </div>
            {canEdit && (
                <div className="flex items-center gap-1">
                    <IconAction
                        icon={Pencil}
                        label={`Editar desconto em ${offer.nome}`}
                        onClick={() => onEditDiscount(offer)}
                        disabledReason={editable ? null : "Oferta encerrada ou em campanha: o preço não muda"}
                    />
                    <IconAction
                        icon={Trash2}
                        tone="danger"
                        label={`Tirar o produto de ${offer.nome}`}
                        onClick={() => onRemove(offer)}
                        disabledReason={editable ? null : "Oferta encerrada ou em campanha"}
                    />
                </div>
            )}
        </motion.li>
    )
}
