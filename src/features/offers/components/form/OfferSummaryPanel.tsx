"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Megaphone } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { CAMPAIGN_STATUS_LABEL, type CampaignStatus } from "@/features/campaigns/constants"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { OfferSituation } from "../../constants"
import type { OfferCampaignRef } from "../../types"
import { OfferSituationPill } from "../shared/OfferSituationPill"

interface OfferSummaryPanelProps {
    situacao: OfferSituation
    produtos: number
    campanhas: OfferCampaignRef[]
}

/** Painel lateral da oferta: situação ao vivo, quantidade de produtos e campanhas vinculadas. */
export function OfferSummaryPanel({ situacao, produtos, campanhas }: OfferSummaryPanelProps) {
    const slug = useCompanySlug()
    return (
        <section className="space-y-4 rounded-md border bg-card p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Situação</span>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.span key={situacao} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: 0.15 }}>
                        <OfferSituationPill situacao={situacao} />
                    </motion.span>
                </AnimatePresence>
            </div>
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Produtos</span>
                <AnimatedNumber value={produtos} className="font-mono text-sm font-semibold tabular-nums" />
            </div>
            <div className="space-y-2 border-t pt-4">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Megaphone className="h-4 w-4 text-muted-foreground" aria-hidden /> Campanhas vinculadas
                </p>
                {campanhas.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Nenhuma campanha usa esta oferta.</p>
                ) : (
                    <ul className="space-y-1">
                        {campanhas.map((campaign) => (
                            <li key={campaign.id}>
                                <Link href={`/${slug}/campanhas/${campaign.id}`} className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-xs hover:bg-muted">
                                    <span className="truncate">
                                        <span className="font-mono text-muted-foreground">{campaign.codigo}</span> · {campaign.nome}
                                    </span>
                                    <span className="shrink-0 text-muted-foreground">{CAMPAIGN_STATUS_LABEL[campaign.status as CampaignStatus] ?? campaign.status}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    )
}
