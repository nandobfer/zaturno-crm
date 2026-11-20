"use client"

import type { ReactNode } from "react"
import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { motion, useReducedMotion } from "framer-motion"
import { Trophy } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { formatGoalValue } from "@/features/goal-types/constants"
import { cn } from "@/lib/utils"
import type { CampaignGoalProgressDto } from "../../types"
import { GoalStatusBadge } from "./GoalStatusBadge"

/** Fração (0–1+) em % com uma casa: 0,4 → "40%". */
export const goalPercent = (value: number) => `${(Math.round(value * 1000) / 10).toLocaleString("pt-BR")}%`
const percent = goalPercent

interface GoalProgressProps {
    goal: CampaignGoalProgressDto
    /** Ações ao lado do realizado (ex.: informar o realizado da meta personalizada). */
    actions?: ReactNode
    /** Conteúdo abaixo da barra (ex.: "Filtro atual", contribuição do vendedor, formulário). */
    children?: ReactNode
}

/**
 * Uma meta: nome, status (texto + cor), realizado "de" meta, % atingida e a barra animada com a
 * marca do ritmo esperado para hoje (só com a campanha em andamento). Personalizadas mostram quem
 * informou o realizado. Usado no detalhe da campanha e no dashboard.
 */
export function GoalProgress({ goal, actions, children }: GoalProgressProps) {
    const reduceMotion = useReducedMotion()
    const formatValue = (value: number) => formatGoalValue(value, goal.tipoValor)
    const width = goal.progresso === null ? 0 : Math.min(100, goal.progresso * 100)
    const pace = goal.ritmoEsperado !== null && goal.valor > 0 ? Math.min(100, (goal.ritmoEsperado / goal.valor) * 100) : null
    const reached = goal.status === "atingida" || goal.atingida

    return (
        <div className="space-y-1.5" data-testid={`goal-${goal.goalTypeId}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="flex items-center gap-1.5">
                        {reached && <Trophy className="h-3.5 w-3.5 text-success" aria-label="Meta atingida" />}
                        {goal.nome}
                    </span>
                    {goal.status && <GoalStatusBadge status={goal.status} />}
                </span>
                <span className="flex items-center gap-1 tabular-nums">
                    {goal.realizado === null ? <span className="text-muted-foreground">—</span> : <AnimatedNumber value={goal.realizado} formatter={formatValue} className={cn("font-mono font-semibold", reached && "text-success")} />}
                    <span className="text-muted-foreground"> de {formatValue(goal.valor)}</span>
                    {goal.progresso !== null && (
                        <span className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold" data-testid="goal-percent">
                            {percent(goal.progresso)}
                        </span>
                    )}
                    {actions}
                </span>
            </div>
            <div className="relative">
                <div role="progressbar" aria-label={`Progresso de ${goal.nome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} className="h-2 overflow-hidden rounded-full bg-muted">
                    <motion.div className={cn("h-full rounded-full", reached ? "bg-success-bold" : "bg-brand-bold")} initial={false} animate={{ width: `${width}%` }} transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }} />
                </div>
                {pace !== null && goal.ritmoEsperado !== null && (
                    <motion.span
                        className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
                        initial={false}
                        animate={{ left: `${pace}%` }}
                        transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
                        title={`Ritmo esperado hoje: ${formatValue(goal.ritmoEsperado)}`}
                        aria-label={`Ritmo esperado hoje: ${formatValue(goal.ritmoEsperado)}`}
                        data-testid="goal-pace"
                        data-pace={Math.round(pace)}
                    />
                )}
            </div>
            {pace !== null && goal.ritmoEsperado !== null && <p className="text-[11px] text-muted-foreground">Ritmo esperado hoje: {formatValue(goal.ritmoEsperado)} ({percent(pace / 100)} da meta)</p>}
            {goal.manual && goal.realizado !== null && goal.realizadoEm && (
                <p className="text-[11px] text-muted-foreground">
                    Informado{goal.realizadoPorNome ? ` por ${goal.realizadoPorNome}` : ""} em {format(parseISO(goal.realizadoEm), "dd/MM/yyyy", { locale: ptBR })}
                </p>
            )}
            {children}
        </div>
    )
}
