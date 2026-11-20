"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/zaturno/utils"
import type { SliderMark } from "./slider"

export type RangeValue = [number, number]
type Index = 0 | 1

/** O que acontece quando um ponto encosta no outro: empurra o outro junto, ou passa por ele (trocam de lugar). */
export type RangeCollision = "push" | "swap"

export interface RangeThumb {
    "aria-label": string
    /** Classes do polegar (ex.: cor da borda e do anel de foco). Padrão: cor primária. */
    className?: string
}

export interface RangeSliderProps {
    value: RangeValue
    onChange: (value: RangeValue) => void
    min: number
    max: number
    step?: number
    /** Distância mínima entre os pontos. Padrão: `step`. */
    minGap?: number
    /** Padrão: `"push"`. */
    collision?: RangeCollision
    thumbs: [RangeThumb, RangeThumb]
    /** Classes das três faixas do trilho: antes, entre e depois dos pontos. Padrão: neutro / cor da marca / neutro (tokens do DS). */
    segments?: [string, string, string]
    /** Texto acessível do valor (ex.: "6 meses"). */
    formatValue?: (value: number) => string
    /** Marcas abaixo do trilho; clicar leva o ponto mais próximo. */
    marks?: readonly SliderMark[]
    disabled?: boolean
    className?: string
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/**
 * Novo par de valores ao levar o ponto `index` para `to`, e qual ponto fica "na mão" depois (muda ao trocar
 * de lugar). Em "swap", perto demais do outro ponto ele fica onde está; com `jumpOver` (teclado), salta por cima.
 */
export function moveRangeThumb(
    value: RangeValue,
    index: Index,
    to: number,
    { min, max, step = 1, minGap = step, collision = "push", jumpOver = false }: Pick<RangeSliderProps, "min" | "max" | "step" | "minGap" | "collision"> & { jumpOver?: boolean },
): { value: RangeValue; active: Index } {
    const snapped = clamp(min + Math.round((to - min) / step) * step, min, max)
    if (collision === "push") {
        if (index === 0) {
            const low = Math.min(snapped, max - minGap)
            return { value: [low, Math.max(value[1], low + minGap)], active: 0 }
        }
        const high = Math.max(snapped, min + minGap)
        return { value: [Math.min(value[0], high - minGap), high], active: 1 }
    }
    const other = value[index === 0 ? 1 : 0]
    let target = snapped
    if (Math.abs(target - other) < minGap) {
        // Arrastando, não salta (evitaria tremer com o cursor parado sobre o outro ponto).
        target = jumpOver ? other + Math.sign(snapped - value[index]) * minGap : other
        if (target === other || target < min || target > max) return { value, active: index }
    }
    return target <= other ? { value: [target, other], active: 0 } : { value: [other, target], active: 1 }
}

/** ~10% da faixa, em passos inteiros. */
const bigStep = (step: number, min: number, max: number) => step * Math.max(1, Math.round((max - min) / 10 / step))

const STEP_KEYS: Record<string, (current: number, step: number, min: number, max: number) => number> = {
    ArrowRight: (n, s) => n + s,
    ArrowUp: (n, s) => n + s,
    ArrowLeft: (n, s) => n - s,
    ArrowDown: (n, s) => n - s,
    PageUp: (n, s, min, max) => n + bigStep(s, min, max),
    PageDown: (n, s, min, max) => n - bigStep(s, min, max),
    Home: (_n, _s, min) => min,
    End: (_n, _s, _min, max) => max,
}

/**
 * Slider de dois pontos do CRM (faixa de valores), no visual do `Slider`. Em `collision="push"` um ponto
 * empurra o outro ao encostar; em `"swap"` passa por ele e os dois trocam de lugar. Arrastar, clicar no
 * trilho ou numa marca leva o ponto mais próximo. Teclado: setas, PageUp/PageDown (10% da faixa), Home/End.
 */
export function RangeSlider({ value, onChange, min, max, step = 1, minGap, collision, thumbs, segments, formatValue, marks, disabled, className }: RangeSliderProps) {
    const reduceMotion = useReducedMotion()
    const trackRef = useRef<HTMLDivElement>(null)
    const thumbRefs = useRef<Array<HTMLSpanElement | null>>([])
    const [dragging, setDragging] = useState<Index | null>(null)
    const [before, between, after] = segments ?? ["bg-neutral", "bg-brand-bold", "bg-neutral"]
    const percent = (n: number) => ((n - min) / (max - min)) * 100
    const nearest = (to: number): Index => (Math.abs(to - value[0]) <= Math.abs(to - value[1]) ? 0 : 1)

    const move = (index: Index, to: number, jumpOver = false) => {
        const next = moveRangeThumb(value, index, to, { min, max, step, minGap, collision, jumpOver })
        if (next.value[0] !== value[0] || next.value[1] !== value[1]) onChange(next.value)
        return next.active
    }
    const valueAt = (clientX: number) => {
        const rect = trackRef.current!.getBoundingClientRect()
        return min + clamp((clientX - rect.left) / rect.width, 0, 1) * (max - min)
    }

    const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
        if (disabled || event.button !== 0) return
        const to = valueAt(event.clientX)
        const picked = (event.target as HTMLElement).closest<HTMLElement>("[data-thumb]")?.dataset.thumb
        const index = picked !== undefined ? (Number(picked) as Index) : nearest(to)
        event.currentTarget.setPointerCapture(event.pointerId)
        event.preventDefault()
        const active = picked !== undefined ? index : move(index, to)
        thumbRefs.current[active]?.focus()
        setDragging(active)
    }
    const onKeyDown = (index: Index) => (event: KeyboardEvent<HTMLSpanElement>) => {
        const stepKey = STEP_KEYS[event.key]
        if (disabled || !stepKey) return
        event.preventDefault()
        const active = move(index, stepKey(value[index], step, min, max), true)
        if (active !== index) thumbRefs.current[active]?.focus()
    }

    return (
        <div className={cn("w-full", className)}>
            <div
                onPointerDown={onPointerDown}
                onPointerMove={(event) => dragging !== null && setDragging(move(dragging, valueAt(event.clientX)))}
                onPointerUp={() => setDragging(null)}
                onLostPointerCapture={() => setDragging(null)}
                className={cn("touch-none select-none px-2.5 py-1.5", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}
            >
                <div ref={trackRef} className={cn("relative h-2 rounded-full", after)}>
                    <span className={cn("absolute inset-y-0 left-0 rounded-l-full", before)} style={{ width: `${percent(value[0])}%` }} />
                    <span className={cn("absolute inset-y-0", between)} style={{ left: `${percent(value[0])}%`, width: `${percent(value[1]) - percent(value[0])}%` }} />
                    {thumbs.map((thumb, i) => (
                        <span
                            key={i}
                            ref={(node) => {
                                thumbRefs.current[i] = node
                            }}
                            data-thumb={i}
                            role="slider"
                            tabIndex={disabled ? -1 : 0}
                            aria-label={thumb["aria-label"]}
                            aria-valuemin={min}
                            aria-valuemax={max}
                            aria-valuenow={value[i]}
                            aria-valuetext={formatValue?.(value[i]!)}
                            aria-disabled={disabled || undefined}
                            onKeyDown={onKeyDown(i as Index)}
                            className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-none"
                            style={{ left: `${percent(value[i]!)}%` }}
                        >
                            <motion.span
                                aria-hidden
                                className={cn("block h-5 w-5 rounded-full border-2 border-brand bg-surface-raised shadow-sm ring-[color-mix(in_oklab,var(--sp-background-brand-bold)_30%,transparent)] group-focus-visible:ring-4", thumb.className)}
                                animate={{ scale: dragging === i && !reduceMotion ? 1.2 : 1 }}
                                whileHover={disabled || reduceMotion ? undefined : { scale: 1.15 }}
                                transition={{ duration: 0.15, ease: "easeOut" }}
                            />
                        </span>
                    ))}
                </div>
            </div>
            {marks && marks.length > 0 && (
                <div aria-hidden className="relative mx-2.5 mt-1.5 h-4 text-[11px] text-subtlest">
                    {marks.map((mark) => (
                        <button
                            key={mark.value}
                            type="button"
                            tabIndex={-1}
                            disabled={disabled}
                            onClick={() => move(nearest(mark.value), mark.value)}
                            className={cn(
                                "absolute -translate-x-1/2 tabular-nums transition-colors hover:text-default disabled:pointer-events-none",
                                (mark.value === value[0] || mark.value === value[1]) && "font-semibold text-default",
                            )}
                            style={{ left: `${percent(mark.value)}%` }}
                        >
                            {mark.label ?? mark.value}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
