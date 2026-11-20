"use client"

import { useRef } from "react"
import { AnimatePresence } from "framer-motion"
import { useDroppable } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { useVirtualizer } from "@tanstack/react-virtual"
import { motion } from "framer-motion"
import { CheckCircle2, Flame, Info, MessageSquare, Plus, UserRound } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import { CREATABLE_STAGES, STAGE_LABEL, STAGE_RULE, type ActiveStage, type CreatableStage } from "../constants"
import type { FunnelColumnDto, LeadCardDto } from "../types"
import { SortableLeadCard, type LeadCardActions } from "./LeadCard"

const COLUMN_STYLE: Record<ActiveStage, { border: string; icon: typeof Flame }> = {
    prospeccao: { border: "border-t-stage-prospeccao", icon: MessageSquare },
    lead: { border: "border-t-stage-lead", icon: UserRound },
    venda_quente: { border: "border-t-stage-venda-quente", icon: Flame },
    convertido: { border: "border-t-stage-convertido", icon: CheckCircle2 },
}

const VIRTUALIZE_ABOVE = 50
const CARD_ESTIMATE = 150
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

interface FunnelColumnProps {
    stage: ActiveStage
    column: FunnelColumnDto
    actionsFor: (card: LeadCardDto) => LeadCardActions
    canDrag: boolean
    /** Criação manual (botão "+"); ausente = sem permissão. Só nas colunas em que lead pode nascer. */
    onCreate?: (stage: CreatableStage) => void
}

const isCreatable = (stage: ActiveStage): stage is CreatableStage => (CREATABLE_STAGES as readonly string[]).includes(stage)

/** Coluna do kanban: regra da etapa, contagem, "Em cotação" e cards (virtualizada acima de 50). */
export function FunnelColumn({ stage, column, actionsFor, canDrag, onCreate }: FunnelColumnProps) {
    const { setNodeRef, isOver } = useDroppable({ id: `column-${stage}`, data: { etapa: stage } })
    const scrollRef = useRef<HTMLDivElement>(null)
    const virtualize = column.cards.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: column.cards.length, getScrollElement: () => scrollRef.current, estimateSize: () => CARD_ESTIMATE, overscan: 6 })
    const Icon = COLUMN_STYLE[stage].icon

    return (
        <section
            ref={setNodeRef}
            aria-label={STAGE_LABEL[stage]}
            data-stage={stage}
            className={cn("flex min-h-[560px] flex-col rounded-md border border-t-4 bg-muted/60 p-2.5 transition-colors", COLUMN_STYLE[stage].border, isOver && "bg-primary/5 ring-1 ring-primary/30")}
        >
            <header className="mb-2 flex items-center justify-between gap-1 border-b pb-2">
                <div className="flex min-w-0 items-center gap-1.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <h2 className="truncate text-xs font-semibold leading-tight">{STAGE_LABEL[stage]}</h2>
                    <TooltipProvider>
                        <Tooltip delayDuration={150}>
                            <TooltipTrigger className="text-muted-foreground" aria-label={`Regra de ${STAGE_LABEL[stage]}`}>
                                <Info className="h-3.5 w-3.5" />
                            </TooltipTrigger>
                            <TooltipContent className="max-w-[260px] text-xs">{STAGE_RULE[stage]}</TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    <AnimatedNumber value={column.total} className="shrink-0 rounded-sm border bg-background px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums" />
                    {onCreate && isCreatable(stage) && (
                        <motion.button
                            type="button"
                            whileHover={{ scale: 1.08 }}
                            whileTap={{ scale: 0.92 }}
                            transition={{ duration: 0.15 }}
                            onClick={() => onCreate(stage)}
                            className="rounded-sm border bg-background p-0.5 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                            aria-label={`Novo lead em ${STAGE_LABEL[stage]}`}
                            title={`Novo lead em ${STAGE_LABEL[stage]}`}
                        >
                            <Plus className="h-3.5 w-3.5" aria-hidden />
                        </motion.button>
                    )}
                </div>
            </header>

            {column.emCotacao > 0 ? (
                <div className="mb-2 flex items-center justify-between rounded border bg-background px-2 py-1 font-mono text-xs tabular-nums">
                    <span className="font-sans text-muted-foreground">Em cotação:</span>
                    <AnimatedNumber value={column.emCotacao} formatter={brl} className="font-semibold text-emerald-600" />
                </div>
            ) : (
                (stage === "prospeccao" || stage === "lead") &&
                column.total > 0 && <p className="mb-2 rounded border border-dashed bg-background px-2 py-1 text-[11px] text-muted-foreground">Cotação só a partir de Venda quente.</p>
            )}

            <div ref={scrollRef} className="max-h-[640px] flex-1 space-y-2 overflow-y-auto pr-0.5">
                <SortableContext items={column.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
                    {column.cards.length === 0 ? (
                        <div className="flex h-40 flex-col items-center justify-center rounded border border-dashed p-3 text-center text-muted-foreground">
                            <p className="text-xs font-medium">Nenhum lead nesta etapa</p>
                            <p className="mt-1 text-[11px]">{STAGE_RULE[stage]}</p>
                        </div>
                    ) : virtualize ? (
                        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                            {virtualizer.getVirtualItems().map((item) => {
                                const card = column.cards[item.index]!
                                return (
                                    <div key={card.id} ref={virtualizer.measureElement} data-index={item.index} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)`, paddingBottom: 8 }}>
                                        <SortableLeadCard card={card} actions={actionsFor(card)} disabled={!canDrag} />
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        <AnimatePresence initial={false}>
                            {column.cards.map((card) => (
                                <SortableLeadCard key={card.id} card={card} actions={actionsFor(card)} disabled={!canDrag} />
                            ))}
                        </AnimatePresence>
                    )}
                </SortableContext>
            </div>
        </section>
    )
}
