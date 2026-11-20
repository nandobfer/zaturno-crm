"use client"

import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowLeft, Check, ChevronDown, ChevronRight, Search, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { normalizeText } from "@/lib/constants/ufs"
import { cn } from "@/lib/utils"
import { TEXT_SOURCE, currentSourceText, fieldsOf, type SourceCatalog, type VariableSource } from "../utils/variables"

type Picked<T extends string> = { tipo: T; campo?: string }

const matches = (text: string, term: string) => !term || normalizeText(text).includes(term)

interface SourcePickerProps<T extends string> {
    catalog: SourceCatalog<T>
    /** Nome da variável para leitores de tela (ex.: "Mensagem {{1}}"). */
    label: string
    value: VariableSource<T> | undefined
    open: boolean
    onOpenChange: (open: boolean) => void
    onPick: (source: Picked<T>) => void
    disabled?: boolean
}

const slide = {
    enter: (direction: number) => ({ opacity: 0, x: direction * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (direction: number) => ({ opacity: 0, x: direction * -24 }),
}
const item = { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 } } as const

/**
 * Origem de uma variável em dois níveis, com busca: botão que expande os tipos de origem do
 * catálogo (cards em 2 colunas) e, ao escolher um, só os campos daquela origem (com "voltar"). No
 * primeiro nível a busca também encontra campos ("cidade" → Cliente · Cidade). Texto livre fecha direto.
 */
export function SourcePicker<T extends string>({ catalog, label, value, open, onOpenChange, onPick, disabled }: SourcePickerProps<T>) {
    const reduced = useReducedMotion()
    const triggerRef = useRef<HTMLButtonElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const [level, setLevel] = useState<T | null>(null)
    const [direction, setDirection] = useState(1)
    const [query, setQuery] = useState("")
    const term = normalizeText(query)
    const current = currentSourceText(catalog, value)
    const Icon: LucideIcon | null = value ? catalog.icons[value.tipo] : null
    const panelId = `source-panel-${label.replace(/\W+/g, "-")}`
    const duration = reduced ? 0 : 0.18
    const fieldSources = catalog.order.filter((tipo) => tipo !== TEXT_SOURCE)
    const labelOf = (tipo: T) => catalog.labels[tipo]
    const iconOf = (tipo: T): LucideIcon => catalog.icons[tipo]

    useEffect(() => {
        if (open) searchRef.current?.focus()
    }, [open, level])

    const origins = catalog.order.filter((tipo) => matches(labelOf(tipo), term))
    const fieldHits = term ? fieldSources.flatMap((tipo) => fieldsOf(catalog, tipo).filter(([, fieldLabel]) => matches(fieldLabel, term)).map(([campo, fieldLabel]) => ({ tipo, campo, fieldLabel }))) : []
    const levelFields = level ? fieldsOf(catalog, level).filter(([, fieldLabel]) => matches(fieldLabel, term)) : []
    const empty = level ? levelFields.length === 0 : origins.length + fieldHits.length === 0

    const toggle = () => {
        if (!open) {
            setDirection(1)
            setQuery("")
            setLevel(value && value.tipo !== TEXT_SOURCE ? value.tipo : null)
        }
        onOpenChange(!open)
    }
    const close = () => {
        onOpenChange(false)
        triggerRef.current?.focus()
    }
    const goTo = (next: T | null) => {
        setDirection(next ? 1 : -1)
        setQuery("")
        setLevel(next)
    }
    const pick = (source: Picked<T>) => {
        onPick(source)
        close()
    }
    const chooseOrigin = (tipo: T) => (tipo === TEXT_SOURCE ? pick({ tipo }) : goTo(tipo))

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return
        event.stopPropagation()
        if (query) return setQuery("")
        close()
    }
    /** Enter escolhe quando sobra um item só. */
    const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        if (level) {
            if (levelFields.length === 1) pick({ tipo: level, campo: levelFields[0]![0] })
            return
        }
        if (origins.length + fieldHits.length !== 1) return
        if (origins[0]) chooseOrigin(origins[0])
        else pick({ tipo: fieldHits[0]!.tipo, campo: fieldHits[0]!.campo })
    }

    return (
        <div onKeyDown={onKeyDown}>
            <button
                ref={triggerRef}
                type="button"
                onClick={toggle}
                disabled={disabled}
                aria-expanded={open}
                aria-controls={panelId}
                aria-label={`Origem de ${label}: ${current ?? "não escolhida"}`}
                className={cn(
                    "flex h-10 w-full items-center gap-2 rounded-md border bg-background px-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                    open && "border-primary",
                    !current && "text-muted-foreground",
                )}
            >
                {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />}
                <span className="min-w-0 flex-1 truncate">{current ?? "Escolher origem"}</span>
                <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration }} className="flex" aria-hidden>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                </motion.span>
            </button>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        key="panel"
                        id={panelId}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: reduced ? 0 : 0.2 }}
                        className="overflow-hidden"
                    >
                        <div className="mt-2 space-y-2 overflow-hidden rounded-md border bg-muted/30 p-2" data-testid="source-panel">
                            {level && (
                                <div className="flex items-center gap-1">
                                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => goTo(null)} aria-label="Voltar para origens">
                                        <ArrowLeft className="h-4 w-4" />
                                    </Button>
                                    {(() => {
                                        const LevelIcon = iconOf(level)
                                        return <LevelIcon className="h-4 w-4 text-primary" aria-hidden />
                                    })()}
                                    <span className="text-sm font-semibold">{labelOf(level)}</span>
                                </div>
                            )}
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                                <Input
                                    ref={searchRef}
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    onKeyDown={onSearchKeyDown}
                                    placeholder={level ? `Buscar em ${labelOf(level)}` : "Buscar origem"}
                                    aria-label={level ? `Buscar em ${labelOf(level)}` : "Buscar origem"}
                                    className="bg-background pl-8"
                                />
                            </div>

                            <AnimatePresence mode="wait" initial={false} custom={direction}>
                                <motion.div key={level ?? "sources"} custom={direction} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration }}>
                                    {empty ? (
                                        <div className="flex flex-col items-center gap-2 py-4 text-center text-sm text-muted-foreground">
                                            {level ? "Nenhuma opção encontrada" : "Nenhuma origem encontrada"}
                                            <Button type="button" variant="outline" size="sm" onClick={() => setQuery("")}>
                                                Limpar busca
                                            </Button>
                                        </div>
                                    ) : level === null ? (
                                        <div className="space-y-2">
                                            {origins.length > 0 && (
                                                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Origens">
                                                    <AnimatePresence initial={false}>
                                                        {origins.map((tipo) => {
                                                            const SourceIcon = iconOf(tipo)
                                                            return (
                                                                <motion.button
                                                                    key={tipo}
                                                                    layout
                                                                    {...item}
                                                                    transition={{ duration }}
                                                                    type="button"
                                                                    whileTap={{ scale: 0.97 }}
                                                                    onClick={() => chooseOrigin(tipo)}
                                                                    className={cn(
                                                                        "flex items-center gap-2 rounded-md border bg-background px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                                        value?.tipo === tipo && "border-primary bg-primary/5",
                                                                    )}
                                                                >
                                                                    <SourceIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                                                    <span className="min-w-0 flex-1 truncate font-medium">{labelOf(tipo)}</span>
                                                                    {tipo !== TEXT_SOURCE && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                                                                </motion.button>
                                                            )
                                                        })}
                                                    </AnimatePresence>
                                                </div>
                                            )}
                                            {fieldHits.length > 0 && (
                                                <div role="group" aria-label="Campos encontrados" className="grid gap-1">
                                                    <AnimatePresence initial={false}>
                                                        {fieldHits.map((hit) => {
                                                            const HitIcon = iconOf(hit.tipo)
                                                            return (
                                                                <motion.button
                                                                    key={`${hit.tipo}.${hit.campo}`}
                                                                    layout
                                                                    {...item}
                                                                    transition={{ duration }}
                                                                    type="button"
                                                                    onClick={() => pick({ tipo: hit.tipo, campo: hit.campo })}
                                                                    className="flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                >
                                                                    <HitIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                                                                    <span className="flex-1">
                                                                        {labelOf(hit.tipo)} · {hit.fieldLabel}
                                                                    </span>
                                                                </motion.button>
                                                            )
                                                        })}
                                                    </AnimatePresence>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div role="group" aria-label={`Campos de ${labelOf(level)}`} className="grid gap-1">
                                            <AnimatePresence initial={false}>
                                                {levelFields.map(([campo, fieldLabel]) => {
                                                    const active = value?.tipo === level && value.campo === campo
                                                    return (
                                                        <motion.button
                                                            key={campo}
                                                            layout
                                                            {...item}
                                                            transition={{ duration }}
                                                            type="button"
                                                            onClick={() => pick({ tipo: level, campo })}
                                                            aria-pressed={active}
                                                            className={cn(
                                                                "flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                                                active && "bg-background font-medium text-primary",
                                                            )}
                                                        >
                                                            <span className="flex-1">{fieldLabel}</span>
                                                            {active && <Check className="h-4 w-4" aria-hidden />}
                                                        </motion.button>
                                                    )
                                                })}
                                            </AnimatePresence>
                                        </div>
                                    )}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
