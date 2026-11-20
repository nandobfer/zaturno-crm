"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Hourglass } from "lucide-react"
import { listItem } from "@/components/motion/presets"
import { placeText } from "@/features/portfolio/utils/format"
import type { ReturnWarningItemDto } from "../../types"
import { ReturnBadge } from "../badges/PortfolioBadges"

/** Clientes perto de voltar ao Bolsão (issue #88), os mais próximos primeiro: cliente, dono e "Volta ao Bolsão em {n} dias". */
export function ReturnWarningList({ items, total, active, onOpen }: { items: ReturnWarningItemDto[]; total: number; active: boolean; onOpen: (clientId: string) => void }) {
    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="return-warning-title">
            <h2 id="return-warning-title" className="text-sm font-semibold">
                Perto de voltar ao Bolsão {total > items.length && <span className="font-normal text-muted-foreground">({items.length} de {total})</span>}
            </h2>
            {!active ? (
                <p className="mt-3 text-sm text-muted-foreground">A Devolução ao Bolsão está desligada em Configurações › Carteira.</p>
            ) : items.length === 0 ? (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
                    <Hourglass className="h-4 w-4" aria-hidden /> Nenhum cliente perto de voltar ao Bolsão.
                </p>
            ) : (
                <motion.ul className="mt-2 divide-y">
                    <AnimatePresence initial={false}>
                        {items.map((item) => (
                            <motion.li key={item.clientId} layout="position" variants={listItem} initial="hidden" animate="visible" exit="exit">
                                <button type="button" onClick={() => onOpen(item.clientId)} className="flex w-full flex-wrap items-center gap-3 py-2.5 text-left transition-colors hover:bg-muted/50">
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">{item.razaoSocial}</span>
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {placeText(item)} · {item.vendedorNome ?? "Vendedor sem acesso"}
                                        </span>
                                    </span>
                                    <ReturnBadge dias={item.dias} />
                                </button>
                            </motion.li>
                        ))}
                    </AnimatePresence>
                </motion.ul>
            )}
        </section>
    )
}
