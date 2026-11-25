"use client"

import { useRef } from "react"
import { AnimatePresence } from "framer-motion"
import { useDroppable } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useVirtualizer } from "@tanstack/react-virtual"
import { motion } from "framer-motion"
import { GripVertical, Info, Plus } from "lucide-react"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import { AUTOMATION_KEYS, AUTOMATION_LABEL, type FunnelBoardDto, type FunnelColumnDto } from "../board"
import type { FunnelColumnDto as FunnelColumnState, LeadCardDto } from "../types"
import { KANBAN_CARD_ESTIMATE, KANBAN_CARDS_CLASS, KANBAN_COLUMN_CLASS } from "./board-layout"
import { FunnelColumnGlyph } from "./board/column-icons"
import { FunnelColumnMenu } from "./board/FunnelColumnMenu"
import { SortableLeadCard, type LeadCardActions } from "./LeadCard"

/** Prefixo dos ids das colunas arrastáveis (o mesmo do Opex: `col:{key}`). */
export const COLUMN_SORT_PREFIX = "col:"

const VIRTUALIZE_ABOVE = 50
const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

interface FunnelColumnProps {
    board: FunnelBoardDto
    column: FunnelColumnDto
    state: FunnelColumnState
    actionsFor: (card: LeadCardDto) => LeadCardActions
    canDrag: boolean
    /** Criação manual (botão "+"); ausente = sem permissão. Só nas colunas que permitem criação. */
    onCreate?: (stage: string) => void
    /** Menu da coluna (editar/mover/excluir); ausente = sem permissão de configuração. */
    canConfigure: boolean
    onEdit: () => void
    onMove: (direction: -1 | 1) => void
    onDelete: () => void
    onInsertAfter: () => void
    position: number
    total: number
}

/**
 * Coluna do kanban (ZC-29): nome, cor, ícone e descrição vêm da configuração da empresa; contagem,
 * "Em cotação" e cards (virtualizada acima de 50). A alça do cabeçalho reordena a coluna (dnd-kit).
 * ZC-33: a coluna não tem altura própria — herda a do quadro (todas iguais) e os cards rolam por dentro.
 */
export function FunnelColumn({ board, column, state, actionsFor, canDrag, onCreate, canConfigure, onEdit, onMove, onDelete, onInsertAfter, position, total }: FunnelColumnProps) {
    const { setNodeRef, isOver } = useDroppable({ id: `column-${column.key}`, data: { etapa: column.key } })
    const { attributes, listeners, setNodeRef: setSortableRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id: `${COLUMN_SORT_PREFIX}${column.key}`,
        data: { etapa: column.key },
        disabled: !canConfigure,
    })
    const scrollRef = useRef<HTMLDivElement>(null)
    const virtualize = state.cards.length > VIRTUALIZE_ABOVE
    const virtualizer = useVirtualizer({ count: state.cards.length, getScrollElement: () => scrollRef.current, estimateSize: () => KANBAN_CARD_ESTIMATE, overscan: 6 })
    const automations = AUTOMATION_KEYS.filter((name) => board.automacoes[name] === column.key)
    const creatable = column.tipo === "andamento" && column.permiteCriacao
    const firstQuote = board.automacoes.primeiraCotacao
    const notice = column.cancelaCotacoes && firstQuote ? `Cotação só a partir de ${board.colunas.find((item) => item.key === firstQuote)?.nome ?? firstQuote}.` : null

    return (
        <section
            ref={(node) => {
                setNodeRef(node)
                setSortableRef(node)
            }}
            aria-label={column.nome}
            data-stage={column.key}
            style={{ transform: CSS.Translate.toString(transform), transition, borderTopColor: column.cor }}
            className={cn(KANBAN_COLUMN_CLASS, isOver && "bg-primary/5 ring-1 ring-primary/30", isDragging && "z-10 opacity-70 shadow-lg")}
        >
            <header className="mb-2 flex items-center justify-between gap-1 border-b pb-2">
                <div className="flex min-w-0 items-center gap-1.5">
                    {canConfigure && (
                        <button
                            type="button"
                            ref={setActivatorNodeRef}
                            {...attributes}
                            {...listeners}
                            aria-label={`Mover a coluna ${column.nome}`}
                            title="Arraste para reordenar"
                            className="cursor-grab touch-none rounded-sm p-0.5 text-muted-foreground hover:bg-neutral-subtle-hovered active:cursor-grabbing"
                        >
                            <GripVertical className="h-3.5 w-3.5" aria-hidden />
                        </button>
                    )}
                    <FunnelColumnGlyph icon={column.icone} className="h-4 w-4" />
                    <h2 className="truncate text-xs font-semibold leading-tight">{column.nome}</h2>
                    <TooltipProvider>
                        <Tooltip delayDuration={150}>
                            <TooltipTrigger className="text-muted-foreground" aria-label={`Regra de ${column.nome}`}>
                                <Info className="h-3.5 w-3.5" />
                            </TooltipTrigger>
                            <TooltipContent className="max-w-[280px] text-xs">{column.descricao || "Sem descrição."}</TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    <AnimatedNumber value={state.total} className="shrink-0 rounded-sm border bg-background px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums" />
                    {onCreate && creatable && (
                        <motion.button
                            type="button"
                            whileHover={{ scale: 1.08 }}
                            whileTap={{ scale: 0.92 }}
                            transition={{ duration: 0.15 }}
                            onClick={() => onCreate(column.key)}
                            className="rounded-sm border bg-background p-0.5 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                            aria-label={`Novo lead em ${column.nome}`}
                            title={`Novo lead em ${column.nome}`}
                        >
                            <Plus className="h-3.5 w-3.5" aria-hidden />
                        </motion.button>
                    )}
                    {canConfigure && <FunnelColumnMenu board={board} column={column} position={position} total={total} onEdit={onEdit} onMove={onMove} onDelete={onDelete} />}
                </div>
            </header>

            {automations.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1">
                    {automations.map((name) => (
                        <span key={name} className="rounded-full border border-default bg-background px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {AUTOMATION_LABEL[name]}
                        </span>
                    ))}
                </div>
            )}

            {state.emCotacao > 0 ? (
                <div className="mb-2 flex items-center justify-between rounded border bg-background px-2 py-1 font-mono text-xs tabular-nums">
                    <span className="font-sans text-muted-foreground">Em cotação:</span>
                    <AnimatedNumber value={state.emCotacao} formatter={brl} className="font-semibold text-success" />
                </div>
            ) : (
                notice && state.total > 0 && <p className="mb-2 rounded border border-dashed bg-background px-2 py-1 text-[11px] text-muted-foreground">{notice}</p>
            )}

            <div ref={scrollRef} className={KANBAN_CARDS_CLASS} data-testid={`funnel-column-cards-${column.key}`}>
                <SortableContext items={state.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
                    {state.cards.length === 0 ? (
                        <div className="flex h-full min-h-40 flex-col items-center justify-center rounded border border-dashed p-3 text-center text-muted-foreground">
                            <p className="text-xs font-medium">Nenhum lead nesta etapa</p>
                            <p className="mt-1 text-[11px]">{column.descricao || "Arraste um card para cá."}</p>
                        </div>
                    ) : virtualize ? (
                        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
                            {virtualizer.getVirtualItems().map((item) => {
                                const card = state.cards[item.index]!
                                return (
                                    <div key={card.id} ref={virtualizer.measureElement} data-index={item.index} style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)`, paddingBottom: 8 }}>
                                        <SortableLeadCard card={card} actions={actionsFor(card)} disabled={!canDrag} />
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        <AnimatePresence initial={false}>
                            {state.cards.map((card) => (
                                <SortableLeadCard key={card.id} card={card} actions={actionsFor(card)} disabled={!canDrag} />
                            ))}
                        </AnimatePresence>
                    )}
                </SortableContext>
            </div>

            {canConfigure && (
                <button
                    type="button"
                    onClick={onInsertAfter}
                    className="mt-1 flex items-center justify-center gap-1 rounded border border-dashed py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                    aria-label={`Nova coluna depois de ${column.nome}`}
                >
                    <Plus className="h-3 w-3" aria-hidden /> Coluna
                </button>
            )}
        </section>
    )
}
