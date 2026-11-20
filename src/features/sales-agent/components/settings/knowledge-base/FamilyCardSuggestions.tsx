"use client"

import { useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { BookOpen, Check, ChevronDown, Layers, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { EmptyState } from "@/components/feedback/EmptyState"
import { Field } from "@/components/crm/field"
import { AiSuggestedBadge } from "@/components/ui/ai-suggested-badge"
import { listItem } from "@/components/motion/presets"
import { MAX_DIFFERENTIALS } from "../../../constants"
import { KNOWLEDGE_MESSAGES } from "../../../knowledge/constants"
import { cardInputSchema, type CardInput } from "../../../schemas"
import type { KnowledgeSuggestionDto } from "../../../knowledge/types"

type Decide = (ids: string[], decisao: "aceitar" | "recusar", ficha?: CardInput) => void

function Actions({ onAccept, onRefuse, pending, acceptLabel = "Aceitar" }: { onAccept: () => void; onRefuse: () => void; pending: boolean; acceptLabel?: string }) {
    return (
        <div className="flex shrink-0 gap-1">
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1" disabled={pending} onClick={onAccept}>
                <Check className="h-3.5 w-3.5" aria-hidden /> {acceptLabel}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 gap-1" disabled={pending} onClick={onRefuse}>
                <X className="h-3.5 w-3.5" aria-hidden /> Recusar
            </Button>
        </div>
    )
}

/**
 * Aba "Famílias": família sugerida (com o trecho), Aceitar e Recusar. Aceitar grava uma opção no atributo de
 * produto da família, então exige `settings.products.manage` (como "Nova família"); sem ela, botões desabilitados e o aviso.
 */
export function FamilySuggestions({ rows, canAccept, pending, onDecide }: { rows: KnowledgeSuggestionDto[]; canAccept: boolean; pending: boolean; onDecide: Decide }) {
    if (rows.length === 0) return <EmptyState icon={Layers} title="Nenhuma família sugerida" description="As famílias citadas no documento já existem." className="py-6" />
    return (
        <div className="space-y-2">
            {!canAccept && <p className="rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">{KNOWLEDGE_MESSAGES.productsRequired}</p>}
            <ul className="divide-y">
                <AnimatePresence initial={false}>
                    {rows.map((row) => (
                        <motion.li key={row.id} variants={listItem} initial="hidden" animate="visible" exit="exit" className="flex items-center gap-3 py-2">
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium">{row.familia}</p>
                                {row.trecho && <p className="truncate text-xs italic text-muted-foreground">“{row.trecho}”</p>}
                            </div>
                            <Actions pending={pending || !canAccept} onAccept={() => onDecide([row.id], "aceitar")} onRefuse={() => onDecide([row.id], "recusar")} />
                        </motion.li>
                    ))}
                </AnimatePresence>
            </ul>
        </div>
    )
}

function toCard(dados: Record<string, unknown>): CardInput {
    const parsed = cardInputSchema.safeParse({ ...dados, familiaSuperior: null, ativa: false })
    return parsed.success ? parsed.data : { paraQueServe: String(dados.paraQueServe ?? ""), quandoIndicar: "", quandoNaoIndicar: "", diferenciais: [], faq: [], familiaSuperior: null, ativa: false }
}

/** Ficha sugerida: abre para editar antes de aceitar; aceita entra INATIVA em Fichas, com o selo. */
function CardSuggestion({ row, pending, onDecide }: { row: KnowledgeSuggestionDto; pending: boolean; onDecide: Decide }) {
    const [open, setOpen] = useState(false)
    const [card, setCard] = useState<CardInput>(() => toCard(row.dados))
    const valid = cardInputSchema.safeParse(card)
    const error = valid.success ? undefined : valid.error.issues[0]?.message
    const set = (patch: Partial<CardInput>) => setCard((current) => ({ ...current, ...patch }))
    return (
        <motion.li variants={listItem} initial="hidden" animate="visible" exit="exit" className="py-2">
            <div className="flex items-center gap-3">
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
                    <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.15 }}>
                        <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
                    </motion.span>
                    <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{row.familia}</span>
                        <span className="block truncate text-xs text-muted-foreground">{card.paraQueServe}</span>
                    </span>
                    <AiSuggestedBadge />
                </button>
                <Actions pending={pending || !valid.success} acceptLabel="Aceitar ficha" onAccept={() => valid.success && onDecide([row.id], "aceitar", valid.data)} onRefuse={() => onDecide([row.id], "recusar")} />
            </div>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div key="edit" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-3 overflow-hidden pt-3">
                        <Field id={`card-${row.id}-purpose`} label="Para que serve" error={error}>
                            <Textarea id={`card-${row.id}-purpose`} rows={3} value={card.paraQueServe} onChange={(event) => set({ paraQueServe: event.target.value })} />
                        </Field>
                        <Field id={`card-${row.id}-when`} label="Quando indicar">
                            <Textarea id={`card-${row.id}-when`} rows={2} value={card.quandoIndicar} onChange={(event) => set({ quandoIndicar: event.target.value })} />
                        </Field>
                        <Field id={`card-${row.id}-not`} label="Quando não indicar">
                            <Textarea id={`card-${row.id}-not`} rows={2} value={card.quandoNaoIndicar} onChange={(event) => set({ quandoNaoIndicar: event.target.value })} />
                        </Field>
                        <Field id={`card-${row.id}-diffs`} label={`Diferenciais (um por linha, até ${MAX_DIFFERENTIALS})`}>
                            <Textarea id={`card-${row.id}-diffs`} rows={3} value={card.diferenciais.join("\n")} onChange={(event) => set({ diferenciais: event.target.value.split("\n").slice(0, MAX_DIFFERENTIALS) })} />
                        </Field>
                        {card.faq.length > 0 && (
                            <div className="space-y-1">
                                <p className="text-sm font-medium">Perguntas frequentes</p>
                                <ul className="space-y-1 text-xs">
                                    {card.faq.map((item) => (
                                        <li key={item.pergunta} className="rounded-md border p-2">
                                            <p className="font-medium">{item.pergunta}</p>
                                            <p className="text-muted-foreground">{item.resposta}</p>
                                        </li>
                                    ))}
                                </ul>
                                <p className="text-xs text-muted-foreground">As perguntas podem ser editadas na ficha depois de aceitar.</p>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.li>
    )
}

/** Aba "Fichas": cada ficha sugerida abre para editar; aceitar não ativa (alguém revisa e ativa em Fichas). */
export function CardSuggestions({ rows, pending, onDecide }: { rows: KnowledgeSuggestionDto[]; pending: boolean; onDecide: Decide }) {
    if (rows.length === 0) return <EmptyState icon={BookOpen} title="Nenhuma ficha sugerida" description="As famílias do documento já têm ficha, ou o documento não descreve as famílias." className="py-6" />
    return (
        <ul className="divide-y">
            <AnimatePresence initial={false}>
                {rows.map((row) => (
                    <CardSuggestion key={row.id} row={row} pending={pending} onDecide={onDecide} />
                ))}
            </AnimatePresence>
        </ul>
    )
}
