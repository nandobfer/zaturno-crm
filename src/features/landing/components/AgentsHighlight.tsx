"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type TargetAndTransition, type Transition } from "framer-motion"
import type { AgentsHighlightEffect } from "../agents-highlight-schema"
import { usePageVisible, type AgentsHighlightState } from "../hooks/useAgentsHighlight"
import { agentsHighlightParams, resumedParams, startedCycles, type AgentsHighlightParams } from "../utils/agents-highlight"

/**
 * Destaque animado do botão "Agentes" do topo (ZC-61). Só decoração: camadas `aria-hidden` e `pointer-events-none`
 * em volta do botão, que continua o mesmo (nome, `aria-expanded`, clique, Esc e clique fora). Anima apenas `opacity`
 * e `transform`; para com a aba escondida, com o menu aberto, no hover/foco e no fim das chamadas. Ao voltar de uma
 * dessas pausas, continua só com os pulsos que faltam (o ciclo interrompido conta como feito), então `pulsos` é um
 * teto. Com movimento reduzido, fica só o realce parado. Desligado, devolve o botão sem nenhum envoltório.
 */
export function AgentsHighlight({ state, open, children }: { state: AgentsHighlightState; open: boolean; children: ReactNode }) {
    if (!state.config.ativo) return <>{children}</>
    return (
        <HighlightFrame state={state} open={open}>
            {children}
        </HighlightFrame>
    )
}

function HighlightFrame({ state, open, children }: { state: AgentsHighlightState; open: boolean; children: ReactNode }) {
    const reduced = useReducedMotion() ?? false
    const visible = usePageVisible()
    const [quiet, setQuiet] = useState(false)
    const [done, setDone] = useState(false)
    const [consumed, setConsumed] = useState(0)
    const run = resumedParams(agentsHighlightParams(state.config), consumed)
    const playing = state.show && !open && !quiet && !done && visible && run !== null

    return (
        <span
            className="relative isolate inline-flex"
            data-testid="agents-highlight"
            onPointerEnter={() => setQuiet(true)}
            onPointerLeave={() => setQuiet(false)}
            onFocus={() => setQuiet(true)}
            onBlur={() => setQuiet(false)}
        >
            <AnimatePresence>
                {playing && <HighlightLayer key="layer" effect={state.config.efeito} params={run} reduced={reduced} onDone={() => setDone(true)} onStop={(cycles) => setConsumed((value) => value + cycles)} />}
            </AnimatePresence>
            {children}
        </span>
    )
}

const LAYER = "pointer-events-none absolute"

/**
 * Avisa quantos ciclos a camada já começou quando ela sai (hover, foco, menu aberto ou aba escondida), para a próxima
 * entrada seguir só com o que falta. Parado (movimento reduzido) não há ciclo.
 */
function useCycleReport(params: AgentsHighlightParams, reduced: boolean, onStop: (cycles: number) => void) {
    const isPresent = useIsPresent()
    const shownAt = useRef<number | null>(null)
    // Rearma ao voltar a ficar presente: se a camada reaparece no meio da saída (hover rápido), o AnimatePresence reusa
    // a mesma instância, sem remontar, e a contagem precisa recomeçar dali.
    useEffect(() => {
        if (isPresent && shownAt.current === null) shownAt.current = performance.now()
    }, [isPresent])
    useEffect(() => {
        if (isPresent || reduced || shownAt.current === null) return
        onStop(startedCycles((performance.now() - shownAt.current) / 1000, params))
        shownAt.current = null
    }, [isPresent, reduced, params, onStop])
}

function loop(params: AgentsHighlightParams): Transition {
    return { duration: params.duration, delay: params.delay, repeat: params.repeat, repeatDelay: params.repeatDelay, ease: "easeInOut" }
}

/** Quadros de um ciclo por efeito (no mesmo elemento: `opacity` e `transform`). */
function cycleOf(effect: AgentsHighlightEffect, params: AgentsHighlightParams): TargetAndTransition {
    switch (effect) {
        case "aura":
            return { opacity: [0, params.peak, 0], scale: [0.9, params.scale, 0.9] }
        case "anel":
            return { opacity: [params.peak, 0], scale: [1, params.scale + 0.15] }
        case "brilho":
            return { x: ["-150%", "350%"] }
        case "sublinhado":
            return { opacity: [0, params.peak, 0], scaleX: [0, 1, 0] }
    }
}

/** Estado parado (movimento reduzido): o realce no repouso da intensidade, sem loop. */
function restOf(effect: AgentsHighlightEffect, params: AgentsHighlightParams): TargetAndTransition {
    return effect === "brilho" ? { x: "0%", opacity: params.rest } : { opacity: params.rest, scale: 1, scaleX: 1 }
}

const SHAPE: Record<AgentsHighlightEffect, string> = {
    aura: "-inset-x-150 -inset-y-100 -z-10 rounded-full blur-md",
    anel: "-inset-x-100 -inset-y-050 -z-10 rounded-100 border-2",
    brilho: "inset-y-0 left-0 w-1/3 -skew-x-12",
    sublinhado: "inset-x-0 -bottom-050 -z-10 h-025 origin-center rounded-full",
}

function shapeStyle(effect: AgentsHighlightEffect, color: string) {
    if (effect === "aura") return { background: `radial-gradient(closest-side, ${color}, transparent)` }
    if (effect === "anel") return { borderColor: color }
    if (effect === "brilho") return { background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${color} 70%, transparent), transparent)` }
    return { background: color }
}

interface LayerProps {
    params: AgentsHighlightParams
    reduced: boolean
    onDone: () => void
    onStop: (cycles: number) => void
}

function HighlightLayer({ effect, params, reduced, onDone, onStop }: LayerProps & { effect: AgentsHighlightEffect }) {
    useCycleReport(params, reduced, onStop)
    const animate = reduced ? restOf(effect, params) : cycleOf(effect, params)
    const transition = reduced ? { duration: 0 } : loop(params)
    const finite = !reduced && Number.isFinite(params.repeat)
    const shape = (
        <motion.span
            aria-hidden
            data-agents-highlight={effect}
            data-motion={reduced ? "static" : "loop"}
            className={`${LAYER} ${SHAPE[effect]}`}
            style={shapeStyle(effect, params.color)}
            initial={reduced ? false : effect === "brilho" ? { x: "-150%" } : { opacity: 0 }}
            animate={animate}
            transition={transition}
            onAnimationComplete={finite ? onDone : undefined}
        />
    )
    // O brilho atravessa o botão recortado pelo próprio contorno; os demais ficam atrás (ou sob) o rótulo.
    return (
        <motion.span
            aria-hidden
            className={effect === "brilho" ? `${LAYER} inset-0 z-10 overflow-hidden rounded-100` : `${LAYER} inset-0`}
            style={effect === "brilho" ? { opacity: reduced ? 1 : params.peak } : undefined}
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
            {shape}
        </motion.span>
    )
}

/**
 * Versão discreta no celular: um ponto pulsante no botão do menu (o "Agentes" fica dentro do menu fechado). Some com
 * o menu aberto e segue a mesma regra do "já vi".
 */
export function AgentsHighlightDot({ state, open }: { state: AgentsHighlightState; open: boolean }) {
    const reduced = useReducedMotion() ?? false
    const visible = usePageVisible()
    const [done, setDone] = useState(false)
    const [consumed, setConsumed] = useState(0)
    if (!state.config.ativo || !state.config.celular) return null
    const run = resumedParams(agentsHighlightParams(state.config), consumed)
    const playing = state.show && !open && !done && visible && run !== null
    return (
        <AnimatePresence>
            {playing && <DotLayer key="dot" params={run} reduced={reduced} onDone={() => setDone(true)} onStop={(cycles) => setConsumed((value) => value + cycles)} />}
        </AnimatePresence>
    )
}

function DotLayer({ params, reduced, onDone, onStop }: LayerProps) {
    useCycleReport(params, reduced, onStop)
    const finite = !reduced && Number.isFinite(params.repeat)
    return (
        <motion.span
            aria-hidden
            data-testid="agents-highlight-dot"
            className="pointer-events-none absolute right-050 top-050 size-100 rounded-full"
            style={{ background: params.color }}
            initial={reduced ? false : { opacity: 0 }}
            animate={reduced ? { opacity: Math.max(params.rest, 0.6), scale: 1 } : { opacity: [0.4, 1, 0.4], scale: [0.8, params.scale + 0.2, 0.8] }}
            transition={reduced ? { duration: 0 } : loop(params)}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            onAnimationComplete={finite ? onDone : undefined}
        />
    )
}
