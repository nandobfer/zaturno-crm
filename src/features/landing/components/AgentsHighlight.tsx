"use client"

import { useState, type ReactNode } from "react"
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition, type Transition } from "framer-motion"
import type { AgentsHighlightEffect } from "../agents-highlight-schema"
import { usePageVisible, type AgentsHighlightState } from "../hooks/useAgentsHighlight"
import { agentsHighlightParams, type AgentsHighlightParams } from "../utils/agents-highlight"

/**
 * Destaque animado do botão "Agentes" do topo (ZC-61). Só decoração: camadas `aria-hidden` e `pointer-events-none`
 * em volta do botão, que continua o mesmo (nome, `aria-expanded`, clique, Esc e clique fora). Anima apenas `opacity`
 * e `transform`; para com a aba escondida, com o menu aberto, no hover/foco e no fim das chamadas. Com movimento
 * reduzido, fica só o realce parado. Desligado, devolve o botão sem nenhum envoltório.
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
    const params = agentsHighlightParams(state.config)
    const playing = state.show && !open && !quiet && !done && visible

    return (
        <span
            className="relative isolate inline-flex"
            data-testid="agents-highlight"
            onPointerEnter={() => setQuiet(true)}
            onPointerLeave={() => setQuiet(false)}
            onFocus={() => setQuiet(true)}
            onBlur={() => setQuiet(false)}
        >
            <AnimatePresence>{playing && <HighlightLayer key="layer" effect={state.config.efeito} params={params} reduced={reduced} onDone={() => setDone(true)} />}</AnimatePresence>
            {children}
        </span>
    )
}

const LAYER = "pointer-events-none absolute"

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
    sublinhado: "inset-x-0 -bottom-050 h-025 origin-center rounded-full",
}

function shapeStyle(effect: AgentsHighlightEffect, color: string) {
    if (effect === "aura") return { background: `radial-gradient(closest-side, ${color}, transparent)` }
    if (effect === "anel") return { borderColor: color }
    if (effect === "brilho") return { background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${color} 70%, transparent), transparent)` }
    return { background: color }
}

function HighlightLayer({ effect, params, reduced, onDone }: { effect: AgentsHighlightEffect; params: AgentsHighlightParams; reduced: boolean; onDone: () => void }) {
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
    if (!state.config.ativo || !state.config.celular) return null
    const params = agentsHighlightParams(state.config)
    const playing = state.show && !open && !done && visible
    const finite = !reduced && Number.isFinite(params.repeat)
    return (
        <AnimatePresence>
            {playing && (
                <motion.span
                    key="dot"
                    aria-hidden
                    data-testid="agents-highlight-dot"
                    className="pointer-events-none absolute right-050 top-050 size-100 rounded-full"
                    style={{ background: params.color }}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={reduced ? { opacity: Math.max(params.rest, 0.6), scale: 1 } : { opacity: [0.4, 1, 0.4], scale: [0.8, params.scale + 0.2, 0.8] }}
                    transition={reduced ? { duration: 0 } : loop(params)}
                    exit={{ opacity: 0, transition: { duration: 0.2 } }}
                    onAnimationComplete={finite ? () => setDone(true) : undefined}
                />
            )}
        </AnimatePresence>
    )
}
