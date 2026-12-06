"use client"

import { useEffect, useRef, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Button, IconButton } from "@/components/zaturno/button"
import { useStableKeys } from "./useStableKeys"

/** "1º fallback", "2º fallback"… — a posição é a ordem das tentativas. */
export const fallbackLabel = (index: number) => `${index + 1}º fallback`

interface FallbackListProps<T> {
    /** Prefixo dos ids (o do principal + `-fallback`); cada item ganha `-{n}`. */
    idPrefix: string
    value: readonly T[]
    onChange: (next: T[]) => void
    /** Item recém-adicionado (vazio, para a pessoa escolher). */
    emptyItem: () => T
    /** Título e dica da seção (ex.: "Provedores de reserva (fallback)"). */
    title: string
    hint: string
    /** Nome acessível da lista. */
    listLabel: string
    /** Texto da lista vazia. */
    emptyText: string
    /** Conteúdo de cada item: recebe o item, a posição, o rótulo ("1º fallback") e a troca do item inteiro. */
    renderItem: (item: T, index: number, label: string, replace: (next: T) => void) => ReactNode
    readOnly?: boolean
}

/**
 * Mecânica única das listas de reserva (fallback) do app: lista ORDENADA e sem limite, item com o botão de remover,
 * "Adicionar fallback" no fim (foco no item novo), chaves estáveis e entrada/saída animadas. Usada pelos provedores de IA
 * (`FallbackListSection`) e pelos motores de busca do Agente Garimpeiro (ZC-85).
 */
export function FallbackList<T>({ idPrefix, value, onChange, emptyItem, title, hint, listLabel, emptyText, renderItem, readOnly = false }: FallbackListProps<T>) {
    const reduced = useReducedMotion()
    const keys = useStableKeys(value.length)
    const addRef = useRef<HTMLButtonElement>(null)
    const focusIndex = useRef<number | null>(null)
    const itemRefs = useRef(new Map<string, HTMLDivElement>())

    useEffect(() => {
        if (focusIndex.current === null) return
        const key = keys.list[focusIndex.current]
        focusIndex.current = null
        if (key) itemRefs.current.get(key)?.focus()
    })

    const add = () => {
        keys.add()
        focusIndex.current = value.length
        onChange([...value, emptyItem()])
    }
    const remove = (index: number) => {
        keys.remove(index)
        onChange(value.filter((_, position) => position !== index))
        addRef.current?.focus()
    }
    const replace = (index: number, next: T) => onChange(value.map((item, position) => (position === index ? next : item)))
    const motionProps = {
        initial: reduced ? { opacity: 0 } : { opacity: 0, height: 0 },
        animate: reduced ? { opacity: 1 } : { opacity: 1, height: "auto" },
        exit: reduced ? { opacity: 0 } : { opacity: 0, height: 0 },
        transition: { duration: 0.2 },
    }

    return (
        <section className="space-y-3" aria-labelledby={`${idPrefix}-title`}>
            <div className="space-y-1">
                <p id={`${idPrefix}-title`} className="text-sm font-medium">
                    {title}
                </p>
                <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
            <AnimatePresence initial={false}>
                {value.length === 0 && (
                    <motion.p key="vazio" {...motionProps} className="overflow-hidden text-xs text-muted-foreground" role="status">
                        {emptyText}
                    </motion.p>
                )}
            </AnimatePresence>
            <ol className="space-y-3" aria-label={listLabel}>
                <AnimatePresence initial={false}>
                    {value.map((item, index) => {
                        const key = keys.list[index] ?? `item-${index}`
                        const label = fallbackLabel(index)
                        return (
                            <motion.li key={key} {...motionProps} className="overflow-hidden">
                                <div
                                    ref={(node) => {
                                        if (node) itemRefs.current.set(key, node)
                                        else itemRefs.current.delete(key)
                                    }}
                                    tabIndex={-1}
                                    className="space-y-3 rounded-xl border border-dashed border-default p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    role="group"
                                    aria-label={label}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
                                        {!readOnly && <IconButton icon="trash-2" size="sm" label={`Remover ${label}`} onClick={() => remove(index)} />}
                                    </div>
                                    {renderItem(item, index, label, (next) => replace(index, next))}
                                </div>
                            </motion.li>
                        )
                    })}
                </AnimatePresence>
            </ol>
            {!readOnly && (
                <Button ref={addRef} size="sm" fullWidth iconBefore="plus" onClick={add}>
                    Adicionar fallback
                </Button>
            )}
        </section>
    )
}
