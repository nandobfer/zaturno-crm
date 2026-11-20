"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import type { FieldHit } from "./source-options"
import type { SourceOptions, SourcePick } from "./types"

const item = { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 } } as const

interface OriginGridProps {
    options: SourceOptions
    origins: string[]
    value?: SourcePick
    duration: number
    onChoose: (tipo: string) => void
}

/** 1º nível: cards das origens em 2 colunas (seta nas que abrem campos). */
export function OriginGrid({ options, origins, value, duration, onChoose }: OriginGridProps) {
    return (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Origens">
            <AnimatePresence initial={false}>
                {origins.map((tipo) => {
                    const option = options[tipo]!
                    const SourceIcon = option.icon
                    return (
                        <motion.button
                            key={tipo}
                            layout
                            {...item}
                            transition={{ duration }}
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => onChoose(tipo)}
                            className={cn(
                                "flex items-center gap-2 rounded-md border bg-background px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                value?.tipo === tipo && "border-primary bg-primary/5",
                            )}
                        >
                            <SourceIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                            <span className="min-w-0 flex-1 truncate font-medium">{option.label}</span>
                            {option.fields && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                        </motion.button>
                    )
                })}
            </AnimatePresence>
        </div>
    )
}

interface FieldHitListProps {
    options: SourceOptions
    hits: FieldHit[]
    duration: number
    onPick: (source: SourcePick) => void
}

/** 1º nível com busca: campos encontrados em qualquer origem ("Cliente · Cidade"), escolhidos direto. */
export function FieldHitList({ options, hits, duration, onPick }: FieldHitListProps) {
    return (
        <div role="group" aria-label="Campos encontrados" className="grid gap-1">
            <AnimatePresence initial={false}>
                {hits.map((hit) => {
                    const option = options[hit.tipo]!
                    const HitIcon = option.icon
                    return (
                        <motion.button
                            key={`${hit.tipo}.${hit.campo}`}
                            layout
                            {...item}
                            transition={{ duration }}
                            type="button"
                            onClick={() => onPick({ tipo: hit.tipo, campo: hit.campo })}
                            className="flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <HitIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                            <span className="flex-1">
                                {option.label} · {hit.fieldLabel}
                            </span>
                        </motion.button>
                    )
                })}
            </AnimatePresence>
        </div>
    )
}

interface LevelFieldListProps {
    level: string
    levelLabel: string
    fields: Array<[string, string]>
    value?: SourcePick
    duration: number
    onPick: (source: SourcePick) => void
}

/** 2º nível: só os campos da origem escolhida; o atual fica destacado. */
export function LevelFieldList({ level, levelLabel, fields, value, duration, onPick }: LevelFieldListProps) {
    return (
        <div role="group" aria-label={`Campos de ${levelLabel}`} className="grid gap-1">
            <AnimatePresence initial={false}>
                {fields.map(([campo, fieldLabel]) => {
                    const active = value?.tipo === level && value.campo === campo
                    return (
                        <motion.button
                            key={campo}
                            layout
                            {...item}
                            transition={{ duration }}
                            type="button"
                            onClick={() => onPick({ tipo: level, campo })}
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
    )
}
