"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Check, Loader2, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { summarizeActivity } from "../../activity"
import { friendlyError } from "../../friendly"
import type { AssistantStepPart } from "../../types"

interface AssistantActivityLineProps {
    steps: AssistantStepPart[]
    /** O turno segue depois do último passo: o rótulo vira "Pensando…" (no lugar do indicador separado). */
    thinking?: boolean
}

const SWAP = { duration: 0.16, ease: "easeOut" as const }

/**
 * Linha única de atividade (ZC-25): os passos seguidos sem confirmação aparecem numa linha só, com o rótulo humano
 * do passo atual trocando a cada ferramenta e o contador "N ações". A falha mais recente do bloco fica visível em
 * frase amigável; nada de nome de ferramenta, entrada, resultado nem duração.
 */
export function AssistantActivityLine({ steps, thinking = false }: AssistantActivityLineProps) {
    const reduceMotion = useReducedMotion() ?? false
    const { current, count, failureCode } = summarizeActivity(steps)
    const showThinking = thinking && current.state !== "running"
    const running = showThinking || current.state === "running"
    const iconKey = showThinking ? "thinking" : current.state
    const labelKey = showThinking ? "thinking" : current.id
    const label = showThinking ? "Pensando…" : `${current.label}${current.state === "running" ? "…" : ""}`
    const announcement = running ? "Executando ações…" : failureCode ? "Uma ação não deu certo" : "Ações concluídas"
    const swap = reduceMotion ? { initial: false as const } : { initial: { opacity: 0, y: 5 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -5 }, transition: SWAP }

    return (
        <div className={cn("rounded-lg border bg-muted/20 px-2.5 py-1.5 text-xs", failureCode && "border-destructive/30")} data-testid="assistant-step">
            <span className="sr-only" aria-live="polite" data-testid="assistant-activity-status">
                {announcement}
            </span>
            <div className="flex items-center gap-2" aria-live="off">
                <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.span key={iconKey} {...(reduceMotion ? {} : { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.6 }, transition: { duration: 0.15 } })} className="flex">
                            {showThinking ? <ThinkingDots reduceMotion={reduceMotion} /> : current.state === "running" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-label="Em andamento" /> : current.state === "error" ? <X className="h-3.5 w-3.5 text-destructive" aria-label="Não deu certo" /> : <Check className="h-3.5 w-3.5 text-primary" aria-label="Concluído" />}
                        </motion.span>
                    </AnimatePresence>
                </span>
                <span className="relative flex h-4 min-w-0 flex-1 items-center overflow-hidden">
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.span key={labelKey} {...swap} className="block min-w-0 truncate text-muted-foreground" data-testid="assistant-activity-label">
                            {label}
                        </motion.span>
                    </AnimatePresence>
                </span>
                {count >= 2 && (
                    <span className="shrink-0 tabular-nums text-muted-foreground" data-testid="assistant-activity-count">
                        · {count} ações
                    </span>
                )}
                {failureCode && (
                    <span className="min-w-0 flex-[2] truncate text-destructive" title={friendlyError(failureCode)} data-testid="assistant-activity-failure">
                        · {friendlyError(failureCode)}
                    </span>
                )}
            </div>
        </div>
    )
}

function ThinkingDots({ reduceMotion }: { reduceMotion: boolean }) {
    return (
        <span className="flex gap-0.5" aria-label="Pensando">
            {[0, 1, 2].map((dot) => (
                <motion.span key={dot} className="h-1 w-1 rounded-full bg-primary" animate={reduceMotion ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -1.5, 0] }} transition={{ duration: 1, repeat: Infinity, delay: dot * 0.15 }} />
            ))}
        </span>
    )
}
