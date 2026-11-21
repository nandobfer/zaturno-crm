"use client"

import Link from "next/link"
import { animate, motion, useMotionValue, useReducedMotion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { Skeleton } from "@/components/zaturno/skeleton"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import type { CampaignListItemDto } from "../../types"
import { CampaignDispatchSummary } from "../dispatch/CampaignDispatchSummary"
import { CampaignCardFooter } from "./CampaignCardFooter"
import { CampaignCardMeta } from "./CampaignCardMeta"
import { CampaignCardPeople } from "./CampaignCardPeople"
import { CampaignStatusPill } from "./CampaignStatusPill"
import { PendingChangeBadge } from "./PendingChangeBadge"

/**
 * Card da campanha (hover e faixa lateral no padrão dos cards do Smart Desk): o card inteiro abre o
 * detalhe; as ações do rodapé ficam por cima do link e não o acionam.
 */
export function CampaignCard({ campaign }: { campaign: CampaignListItemDto }) {
    const slug = useCompanySlug()
    const reduceMotion = useReducedMotion()
    const href = `/${slug}/campanhas/${campaign.id}`
    // "Apertar" só ao clicar na área que abre a campanha: com `whileTap` no card, os botões do rodapé
    // (Concluir envios, ⋯) também faziam o card inteiro afundar.
    const scale = useMotionValue(1)
    const press = (down: boolean) => {
        if (!reduceMotion) void animate(scale, down ? 0.995 : 1, { duration: 0.15 })
    }
    return (
        <motion.article
            layout="position"
            variants={listItem}
            initial="hidden"
            animate="visible"
            exit="exit"
            whileHover={reduceMotion ? undefined : { y: -2 }}
            style={{ scale }}
            transition={{ duration: 0.2 }}
            aria-label={`Campanha ${campaign.codigo}`}
            className="group relative flex flex-col gap-4 overflow-hidden rounded-md border bg-card p-4 shadow-xs transition-[box-shadow,border-color] duration-200 focus-within:border-primary/40 hover:border-primary/40 hover:shadow-md"
        >
            <span className="pointer-events-none absolute left-0 top-0 h-full w-1 bg-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" aria-hidden />
            <Link
                href={href}
                aria-label={`Abrir campanha ${campaign.codigo} · ${campaign.nome}`}
                data-testid="campaign-card-link"
                onPointerDown={() => press(true)}
                onPointerUp={() => press(false)}
                onPointerLeave={() => press(false)}
                onPointerCancel={() => press(false)}
                className="absolute inset-0 z-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />

            <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-4">
                <header className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">{campaign.codigo}</span>
                        <span className="flex flex-wrap items-center justify-end gap-1">
                            <PendingChangeBadge show={Boolean(campaign.alteracaoPendente)} />
                            <CampaignStatusPill status={campaign.status} />
                        </span>
                    </div>
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">{campaign.nome}</h3>
                    {campaign.objetivo && <p className="line-clamp-2 text-xs leading-normal text-muted-foreground">{campaign.objetivo}</p>}
                </header>

                <CampaignCardMeta campaign={campaign} />

                <CampaignCardPeople campaign={campaign} />

                <CampaignDispatchSummary dispatch={campaign.disparo} status={campaign.status} className="mt-auto border-t pt-3" />
            </div>

            <div className="relative z-10">
                <CampaignCardFooter campaign={campaign} href={href} />
            </div>
        </motion.article>
    )
}

/** Skeleton com o formato do card (cabeçalho, metadados, progresso e rodapé). */
export function CampaignCardSkeleton() {
    return (
        <div className="flex flex-col gap-4 rounded-md border bg-card p-4" aria-hidden data-testid="campaign-card-skeleton">
            <div className="space-y-2">
                <div className="flex items-center justify-between">
                    <Skeleton shape="rect" className="h-3 w-16" />
                    <Skeleton shape="rect" className="h-4 w-20 rounded-full" />
                </div>
                <Skeleton shape="rect" className="h-4 w-3/4" />
                <Skeleton shape="rect" className="h-3" />
            </div>
            <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-2">
                        <Skeleton shape="rect" className="h-3.5 w-3.5" />
                        <Skeleton shape="rect" className="h-3 w-2/3" />
                    </div>
                ))}
            </div>
            <div className="space-y-2 border-t pt-3">
                <Skeleton shape="rect" className="h-1.5 w-full rounded-full" />
                <div className="grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} shape="rect" className="h-6" />
                    ))}
                </div>
            </div>
            <div className="flex items-center justify-between border-t pt-3">
                <Skeleton shape="rect" className="h-3 w-28" />
                <div className="flex gap-1">
                    <Skeleton shape="rect" className="h-8 w-8" />
                    <Skeleton shape="rect" className="h-8 w-20" />
                </div>
            </div>
        </div>
    )
}
