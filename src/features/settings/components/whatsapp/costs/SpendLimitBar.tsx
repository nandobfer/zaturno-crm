"use client"

import { motion, useReducedMotion } from "framer-motion"
import { Lozenge } from "@/components/zaturno/lozenge"
import { cn } from "@/lib/utils"
import { SPEND_ACTION_LABELS, formatBrl } from "@/features/whatsapp/costs/constants"
import type { SpendLevel, SpendLimitStateDto } from "@/features/whatsapp/costs/types"

const BAR: Record<SpendLevel, string> = { ok: "bg-success-bold", atencao: "bg-warning-bold", critico: "bg-danger-bold", atingido: "bg-danger-bold" }
const LEVEL_LABEL: Partial<Record<SpendLevel, { text: string; appearance: "warning" | "danger" }>> = {
    atencao: { text: "Atenção", appearance: "warning" },
    critico: { text: "Crítico", appearance: "danger" },
    atingido: { text: "Limite atingido", appearance: "danger" },
}

const limitText = (value: number | null) => (value === null ? "sem limite" : formatBrl(value))

/** Os três limites e qual vale ("vale o menor"). */
export function limitsSummary(state: Pick<SpendLimitStateDto, "escopo" | "limites" | "vigente">): string {
    const parts = [`Limite do plano: ${limitText(state.limites.plano)}`, `Limite da empresa: ${limitText(state.limites.empresa)}`]
    if (state.escopo === "numero") parts.push(`Limite do número: ${limitText(state.limites.numero)}`)
    return `${parts.join(" · ")} — vale o menor`
}

/**
 * Barra de um limite mensal (ZC-45): consumido / limite, percentual (para baixo; 100% só junto do bloqueio) e a faixa
 * Atenção / Crítico / Limite atingido. Estouro mostra o valor excedido, nunca só a barra cheia.
 */
export function SpendLimitBar({ title, state, sharedConsumption }: { title: string; state: SpendLimitStateDto; sharedConsumption?: number }) {
    const reduceMotion = useReducedMotion()
    const inherited = state.escopo === "numero" && state.limites.numero === null
    const base = state.escopo === "numero" && !inherited ? state.limites.numero : (state.vigente?.valor ?? null)
    const level = LEVEL_LABEL[state.nivel]
    const usage = inherited ? (sharedConsumption ?? state.consumo) : state.consumo
    const text = base === null ? `${formatBrl(state.consumo)} · sem limite` : `${inherited ? "Total da empresa: " : ""}${formatBrl(usage)} / ${formatBrl(base)}${state.percent !== null ? ` (${state.percent}%)` : ""}`
    return (
        <li className="flex flex-col gap-1" data-testid={`spend-limit-${state.numeroId ?? "empresa"}`} data-level={state.nivel}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium">
                    {title}
                    {level && <Lozenge appearance={level.appearance}>{level.text}</Lozenge>}
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{inherited && base !== null ? `${formatBrl(state.consumo)} neste número · ` : ""}{text}</span>
            </div>
            {base !== null && (
                <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(state.percent ?? 0, 100)} aria-valuetext={text} className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                    <motion.div className={cn("h-full rounded-full", BAR[state.nivel])} initial={{ width: 0 }} animate={{ width: `${Math.min(state.percent ?? 0, 100)}%` }} transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }} />
                </div>
            )}
            {state.excedido > 0 && <span className="text-xs font-medium text-danger">Excedido em {formatBrl(state.excedido)}</span>}
            <span className="text-xs text-muted-foreground">{limitsSummary(state)}</span>
            <span className="text-xs text-muted-foreground">
                {inherited ? "Sem limite próprio: valem os limites do plano e da empresa" : `Ao atingir: ${SPEND_ACTION_LABELS[state.aoAtingir]}`}
                {state.acaoEfetiva !== "so_avisar" && state.atingido ? ` · valendo agora: ${SPEND_ACTION_LABELS[state.acaoEfetiva]}` : ""}
            </span>
        </li>
    )
}
