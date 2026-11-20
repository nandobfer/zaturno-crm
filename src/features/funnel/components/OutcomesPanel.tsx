"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Archive, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { LeadCardDto } from "../types"

interface OutcomesPanelProps {
    open: boolean
    onClose: () => void
    perdidos: LeadCardDto[]
    optOut: LeadCardDto[]
    canReopen: boolean
    onReopen: (card: LeadCardDto) => void
    onOpen: (card: LeadCardDto) => void
}

function Item({ card, action }: { card: LeadCardDto; action?: React.ReactNode }) {
    return (
        <motion.li layout="position" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="mb-2 rounded border border-zinc-700 bg-zinc-900 p-2 text-xs">
            <div className="font-medium text-zinc-100">{card.razaoSocial}</div>
            {card.motivoPerda && <div className="mt-1 text-zinc-400">{card.motivoPerda}</div>}
            {action}
        </motion.li>
    )
}

/** Desfechos (Perdido e Opt-out) fora das colunas ativas, em painel recolhível (FR-020). */
export function OutcomesPanel({ open, onClose, perdidos, optOut, canReopen, onReopen, onOpen }: OutcomesPanelProps) {
    return (
        <AnimatePresence initial={false}>
            {open && (
                <motion.aside
                    aria-label="Perdidos e opt-out"
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: 320 }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    className="min-h-[560px] shrink-0 overflow-hidden rounded-md border border-zinc-700 bg-zinc-800 text-zinc-200"
                >
                    <div className="flex h-full w-80 flex-col p-3">
                        <div className="mb-3 flex items-center justify-between border-b border-zinc-700 pb-2">
                            <div className="flex items-center gap-1.5">
                                <Archive className="h-4 w-4 text-zinc-400" aria-hidden />
                                <h2 className="text-xs font-semibold text-white">Perdidos e opt-out</h2>
                            </div>
                            <button type="button" onClick={onClose} className="text-xs font-medium text-zinc-400 hover:text-white">
                                Fechar
                            </button>
                        </div>
                        <div className="flex-1 space-y-3 overflow-y-auto">
                            <section>
                                <div className="mb-1.5 flex justify-between text-xs font-medium">
                                    <span>Perdidos</span>
                                    <span className="font-mono tabular-nums text-zinc-400">{perdidos.length}</span>
                                </div>
                                {perdidos.length === 0 ? (
                                    <p className="rounded border border-zinc-700 bg-zinc-900 p-2 text-xs text-zinc-400">Nenhum cliente marcado como perdido.</p>
                                ) : (
                                    <ul>
                                        <AnimatePresence initial={false}>
                                            {perdidos.map((card) => (
                                                <Item
                                                    key={card.id}
                                                    card={card}
                                                    action={
                                                        <div className="mt-2 flex gap-1">
                                                            <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-zinc-300 hover:bg-zinc-700" onClick={() => onOpen(card)}>
                                                                Ver ficha
                                                            </Button>
                                                            {canReopen && (
                                                                <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-zinc-300 hover:bg-zinc-700" onClick={() => onReopen(card)}>
                                                                    <RotateCcw className="mr-1 h-3 w-3" aria-hidden /> Reabrir como Lead
                                                                </Button>
                                                            )}
                                                        </div>
                                                    }
                                                />
                                            ))}
                                        </AnimatePresence>
                                    </ul>
                                )}
                            </section>
                            <section className="border-t border-zinc-700 pt-2">
                                <div className="mb-1.5 flex justify-between text-xs font-medium">
                                    <span>Opt-out</span>
                                    <span className="font-mono tabular-nums text-zinc-400">{optOut.length}</span>
                                </div>
                                {optOut.length === 0 ? (
                                    <p className="rounded border border-zinc-700 bg-zinc-900 p-2 text-xs text-zinc-400">Nenhum cliente em opt-out.</p>
                                ) : (
                                    <ul>
                                        {optOut.map((card) => (
                                            <Item key={card.id} card={card} />
                                        ))}
                                    </ul>
                                )}
                            </section>
                        </div>
                    </div>
                </motion.aside>
            )}
        </AnimatePresence>
    )
}
