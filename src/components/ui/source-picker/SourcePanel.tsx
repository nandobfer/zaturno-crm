"use client"

import { useEffect, useRef, useState, type KeyboardEvent } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowLeft, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { hasFields, searchSources } from "./source-options"
import { FieldHitList, LevelFieldList, OriginGrid } from "./SourcePanelOptions"
import type { SourceOptions, SourcePick } from "./types"

interface SourcePanelProps {
    options: SourceOptions
    /** Origem atual (destaca o card e o campo). Sem valor, nada fica destacado. */
    value?: SourcePick
    /** Nível em que o painel abre (origem com campos) ou `null` para as origens. */
    initialLevel: string | null
    onPick: (source: SourcePick) => void
}

const slide = {
    enter: (direction: number) => ({ opacity: 0, x: direction * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (direction: number) => ({ opacity: 0, x: direction * -24 }),
}

/**
 * Painel em dois níveis, com busca: cards das origens e, ao escolher uma com campos, só os campos
 * dela (com "voltar"). No 1º nível a busca também encontra campos. Montado a cada abertura: a
 * busca começa vazia. Esc com busca a limpa; sem busca, sobe para quem fecha o painel.
 */
export function SourcePanel({ options, value, initialLevel, onPick }: SourcePanelProps) {
    const reduced = useReducedMotion()
    const searchRef = useRef<HTMLInputElement>(null)
    const [level, setLevel] = useState<string | null>(initialLevel)
    const [direction, setDirection] = useState(1)
    const [query, setQuery] = useState("")
    const duration = reduced ? 0 : 0.18
    const { origins, fieldHits, levelFields, empty } = searchSources(options, query, level)
    const levelOption = level ? options[level] : undefined

    useEffect(() => {
        searchRef.current?.focus()
    }, [level])

    const goTo = (next: string | null) => {
        setDirection(next ? 1 : -1)
        setQuery("")
        setLevel(next)
    }
    const chooseOrigin = (tipo: string) => (hasFields(options, tipo) ? goTo(tipo) : onPick({ tipo }))

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || !query) return
        event.stopPropagation()
        setQuery("")
    }
    /** Enter escolhe quando sobra um item só. */
    const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key !== "Enter") return
        event.preventDefault()
        if (level) {
            if (levelFields.length === 1) onPick({ tipo: level, campo: levelFields[0]![0] })
            return
        }
        if (origins.length + fieldHits.length !== 1) return
        if (origins[0]) chooseOrigin(origins[0])
        else onPick({ tipo: fieldHits[0]!.tipo, campo: fieldHits[0]!.campo })
    }
    const searchLabel = levelOption ? `Buscar em ${levelOption.label}` : "Buscar origem"

    return (
        <div className="mt-2 space-y-2 overflow-hidden rounded-md border bg-muted/30 p-2" data-testid="source-panel" onKeyDown={onKeyDown}>
            {level && levelOption && (
                <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => goTo(null)} aria-label="Voltar para origens">
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <levelOption.icon className="h-4 w-4 text-primary" aria-hidden />
                    <span className="text-sm font-semibold">{levelOption.label}</span>
                </div>
            )}
            <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                    ref={searchRef}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={onSearchKeyDown}
                    placeholder={searchLabel}
                    aria-label={searchLabel}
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
                            {origins.length > 0 && <OriginGrid options={options} origins={origins} value={value} duration={duration} onChoose={chooseOrigin} />}
                            {fieldHits.length > 0 && <FieldHitList options={options} hits={fieldHits} duration={duration} onPick={onPick} />}
                        </div>
                    ) : (
                        <LevelFieldList level={level} levelLabel={levelOption?.label ?? level} fields={levelFields} value={value} duration={duration} onPick={onPick} />
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
