"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { listItem } from "@/components/motion/presets"
import { Button } from "@/components/zaturno/button"
import { Search } from "@/components/zaturno/search"
import { Skeleton } from "@/components/zaturno/skeleton"
import { cn } from "@/lib/utils"
import { DEFAULT_FUNNEL_FILTERS, useFunnelTable } from "@/features/funnel/hooks/useFunnel"
import { useFunnelBoard } from "@/features/funnel/hooks/useFunnelBoard"

const MAX_RESULTS = 8

/** Busca de um lead do funil, no escopo de quem usa. */
export function LeadSearchPicker({ selectedId, onPick, disabled }: { selectedId: string | null; onPick: (id: string) => void; disabled?: boolean }) {
    const [term, setTerm] = useState("")
    const [busca, setBusca] = useState("")
    const { labelOf } = useFunnelBoard()
    const leads = useFunnelTable({ ...DEFAULT_FUNNEL_FILTERS, busca }, 25, [])
    const results = (leads.data?.items ?? []).slice(0, MAX_RESULTS)
    return (
        <div className="min-w-0 space-y-2 contain-inline-size">
            <Search label="Lead" value={term} onValueChange={setTerm} onSearch={(value) => setBusca(value.trim())} debounceMs={350} placeholder="Buscar por cliente ou contato" />
            <div className="max-h-56 min-h-20 overflow-y-auto rounded-md border">
                {leads.isLoading ? (
                    <div className="space-y-2 p-3" aria-busy="true">
                        <Skeleton shape="rect" height="2rem" />
                        <Skeleton shape="rect" height="2rem" />
                    </div>
                ) : leads.isError ? (
                    <div className="flex flex-col items-center gap-2 p-4 text-center text-sm text-muted-foreground">
                        Não foi possível carregar os leads.
                        <Button type="button" size="sm" onClick={() => void leads.refetch()}>
                            Tentar novamente
                        </Button>
                    </div>
                ) : results.length === 0 ? (
                    <p className="p-4 text-center text-sm text-muted-foreground">Nenhum lead encontrado.</p>
                ) : (
                    <ul aria-label="Leads">
                        <AnimatePresence initial={false} mode="popLayout">
                            {results.map((lead) => (
                                <motion.li key={lead.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="border-b last:border-b-0">
                                    <button
                                        type="button"
                                        disabled={disabled}
                                        aria-pressed={selectedId === lead.id}
                                        onClick={() => onPick(lead.id)}
                                        className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted disabled:opacity-60", selectedId === lead.id && "bg-primary/10 hover:bg-primary/10")}
                                    >
                                        <span className="min-w-0 truncate text-sm font-medium" title={lead.razaoSocial}>
                                            {lead.razaoSocial}
                                        </span>
                                        <span className="shrink-0 text-xs text-muted-foreground">{labelOf(lead.etapa)}</span>
                                    </button>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </div>
        </div>
    )
}
