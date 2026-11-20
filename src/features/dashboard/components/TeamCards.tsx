"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { DURATION } from "@/components/motion/presets"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { cn } from "@/lib/utils"
import { TEAM_CARD_CRITICAL, TEAM_CARD_LABEL, TEAM_CARD_ORDER } from "../constants"
import type { TeamCardKey, TeamDto } from "../types"

/** Cartões do Time (FR-066): clicar abre a lista dos itens daquele cartão. */
export function TeamCards({ cards }: { cards: TeamDto["cards"] }) {
    const slug = useCompanySlug()
    const [open, setOpen] = useState<TeamCardKey | null>(null)
    const openCard = open ? cards[open] : null
    return (
        <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
                {TEAM_CARD_ORDER.map((key) => {
                    const total = cards[key]?.total ?? 0
                    const expanded = open === key
                    const critical = TEAM_CARD_CRITICAL.has(key) && total > 0
                    return (
                        <button
                            key={key}
                            type="button"
                            aria-expanded={expanded}
                            aria-controls="team-card-items"
                            onClick={() => setOpen(expanded ? null : key)}
                            data-critica={critical ? "" : undefined}
                            className={cn(
                                "rounded-md border bg-card p-3 text-left transition-colors hover:bg-muted/50",
                                critical && "border-red-600/40 bg-red-600/[0.03]",
                                expanded && "ring-2 ring-primary",
                            )}
                        >
                            <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                                {TEAM_CARD_LABEL[key]}
                                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", expanded && "rotate-180")} aria-hidden />
                            </span>
                            <AnimatedNumber value={total} className="font-mono text-xl font-semibold tabular-nums text-foreground" />
                        </button>
                    )
                })}
            </div>
            <AnimatePresence initial={false}>
                {open && openCard && (
                    <motion.div
                        key={open}
                        id="team-card-items"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: DURATION.base }}
                        className="overflow-hidden rounded-md border bg-card"
                        aria-label={`Itens: ${TEAM_CARD_LABEL[open]}`}
                        role="region"
                    >
                        {openCard.itens.length === 0 ? (
                            <p className="p-4 text-center text-xs text-muted-foreground">Nenhuma conversa neste cartão.</p>
                        ) : (
                            <ul className="divide-y">
                                {openCard.itens.map((item) => (
                                    <li key={item.conversationId}>
                                        <Link href={`/${slug}/atendimento?conversa=${item.conversationId}`} className="flex items-center gap-2 px-3 py-2 text-xs hover:bg-muted">
                                            <span className="min-w-0 flex-1 truncate font-medium">{item.nome}</span>
                                            <span className={cn("shrink-0 text-[11px]", item.responsavelNome ? "text-muted-foreground" : "font-semibold text-amber-700 dark:text-amber-400")}>
                                                {item.responsavelNome ?? "Sem responsável"}
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {openCard.total > openCard.itens.length && (
                            <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
                                Mostrando {openCard.itens.length} de {openCard.total}. Veja todas no atendimento.
                            </p>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
