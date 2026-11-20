"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { AlertTriangle, Calendar, Lock } from "lucide-react"
import { Button } from "@/components/zaturno/button"
import { Switch } from "@/components/zaturno/switch"
import { cn } from "@/lib/utils"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { isSelectableOffer } from "../constants"
import type { OfferDto } from "../types"
import { OfferSituationPill } from "./shared/OfferSituationPill"
import { offerFirstChange, OfferUfPrice, PriceChangeBadge } from "./shared/OfferUfPrice"
import { periodFromForm, sellableOfferItems, todayBrasilia } from "../pricing"
import { ProductThumb } from "@/features/products/components/ProductThumb"
import { endedAtLabel, formatVigencia } from "../utils/vigencia"

const MAX_ITEMS = 4

interface OfferCardProps {
    offer: OfferDto
    canEdit: boolean
    canStartCampaign: boolean
    onToggleActive: (offer: OfferDto, ativa: boolean) => void
    onStartCampaign: (offer: OfferDto) => void
}

/** Card de oferta (visual do protótipo): situação, vigência, produtos com preço final (faixa por UF) e ações. */
export function OfferCard({ offer, canEdit, canStartCampaign, onToggleActive, onStartCampaign }: OfferCardProps) {
    const slug = useCompanySlug()
    const hidden = offer.itens.length - MAX_ITEMS
    const periodo = periodFromForm(offer.vigenciaDias)
    // Item com preço final R$ 0,00 em todas as UFs fica fora da campanha; sem nenhum vendável, não inicia (#54, #132).
    const sellable = new Set(sellableOfferItems(offer.itens, offer.ufs, periodo, todayBrasilia()).map((item) => item.id))
    const startable = isSelectableOffer(offer) && canStartCampaign && offer.itens.length > 0
    const canCampaign = startable && sellable.size > 0
    // Algum preço das UFs da oferta muda dentro da vigência (preço agendado): selo no rodapé.
    const change = offerFirstChange(offer.itens.map((item) => ({ precosBase: item.precosBase, ufs: offer.ufs, linhas: item.linhas, periodo })))
    const endedAt = endedAtLabel(offer.vigencia.fim)

    return (
        <article
            className={cn("flex h-full flex-col gap-2.5 rounded-md border bg-card p-3 shadow-sm transition-shadow hover:shadow-md", offer.situacao === "encerrada" && "opacity-70")}
            aria-label={offer.nome}
        >
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <motion.span key={offer.situacao} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.18 }}>
                            <OfferSituationPill situacao={offer.situacao} />
                        </motion.span>
                        <span className="font-mono text-[11px] text-muted-foreground">{offer.codigo}</span>
                        {offer.campanhasVinculadas.length > 0 && (
                            <span
                                className="inline-flex items-center gap-1 rounded border border-[color-mix(in_oklab,var(--sp-text-brand)_25%,transparent)] bg-brand-subtlest px-1.5 py-0.5 text-[10px] font-semibold text-brand"
                                title={`Em uso por: ${offer.campanhasVinculadas.map((c) => c.codigo).join(", ")}`}
                            >
                                <Lock className="h-2.5 w-2.5" aria-hidden />
                                {offer.campanhasVinculadas.length} {offer.campanhasVinculadas.length > 1 ? "campanhas" : "campanha"}
                            </span>
                        )}
                    </div>
                    <Link href={`/${slug}/ofertas/${offer.id}`} className="block truncate text-sm font-semibold leading-tight hover:underline">
                        {offer.nome}
                    </Link>
                    {offer.descricao && <p className="mt-0.5 line-clamp-2 text-xs leading-normal text-muted-foreground">{offer.descricao}</p>}
                </div>
                {/* Vigência terminada: desligado e travado, não o `ativa` gravado; reabre-se pela vigência (#140, #78). */}
                {canEdit && (
                    <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground" title={endedAt ?? (offer.ativa ? "Desativar oferta" : "Ativar oferta")}>
                        <Switch label={`Oferta ${offer.nome} ativa`} isLabelHidden checked={!endedAt && offer.ativa} disabled={Boolean(endedAt)} onCheckedChange={(checked) => onToggleActive(offer, checked)} />
                    </span>
                )}
            </div>

            <ul className="space-y-1.5 rounded border bg-muted/40 p-2 text-[11px]">
                {offer.itens.slice(0, MAX_ITEMS).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                            <ProductThumb url={item.imagemUrl} className="h-5 w-5 border-0 bg-transparent" iconClassName="h-3.5 w-3.5" />
                            <span className="truncate">
                                <span className="font-mono text-muted-foreground">{item.sku}</span> · {item.nome}
                            </span>
                            {!item.produtoAtivo && <span className="shrink-0 text-warning">(inativo)</span>}
                            {!sellable.has(item.id) && (
                                <span className="shrink-0 text-warning" title="Sem preço final maior que R$ 0,00 nas UFs da oferta: corrija o preço do produto ou o desconto.">
                                    (fora da campanha)
                                </span>
                            )}
                        </span>
                        <OfferUfPrice precosBase={item.precosBase} ufs={offer.ufs} linhas={item.linhas} periodo={periodo} unidade={item.unidade} showChange={false} className="shrink-0 text-[11px]" />
                    </li>
                ))}
                {hidden > 0 && <li className="text-muted-foreground">+ {hidden} produtos</li>}
                {offer.itens.length === 0 && <li className="text-muted-foreground">Oferta sem produtos.</li>}
            </ul>

            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Calendar className="h-3 w-3" aria-hidden />
                {formatVigencia(offer.vigencia)} ·{" "}
                {offer.filiais === "todas" ? "todas as filiais" : `${offer.filiais.length} ${offer.filiais.length === 1 ? "filial" : "filiais"}`}
                {change && <PriceChangeBadge day={change} className="ml-auto" />}
            </div>

            {canCampaign && (
                <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 border-t pt-2">
                    <Button appearance="primary" size="sm" iconBefore="send" onClick={() => onStartCampaign(offer)}>
                        Iniciar campanha
                    </Button>
                </div>
            )}
            {startable && !canCampaign && (
                <motion.p
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.18 }}
                    role="status"
                    className="mt-auto flex items-center gap-1 border-t pt-2 text-[11px] text-warning"
                >
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                    <span>
                        Nenhum produto com preço maior que R$ 0,00.{" "}
                        <Link href={`/${slug}/ofertas/${offer.id}`} className="font-medium underline">
                            Corrija os preços
                        </Link>{" "}
                        para iniciar uma campanha.
                    </span>
                </motion.p>
            )}
        </article>
    )
}
