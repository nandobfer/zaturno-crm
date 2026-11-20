"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, CalendarCheck2, CalendarPlus, Users } from "lucide-react"
import { Lozenge } from "@/components/zaturno/lozenge"
import { Button } from "@/components/zaturno/button"
import { Skeleton } from "@/components/zaturno/skeleton"
import type { SchedulePlan } from "../../utils/schedule-plan"
import { PlanDayList } from "./schedule/plan/PlanDayList"
import { PlanStats } from "./schedule/plan/PlanStats"
import { LIMIT_LABEL, finishLabel, withAccumulated } from "./schedule/plan/plan-format"

interface SchedulePlanViewProps {
    plan: SchedulePlan | null
    total: number
    porMinuto: number
    /** Abre o seletor de data (estado "sem data"). */
    onChooseDate?: () => void
    /** Resumo: previsão, selo e indicadores, sem a lista de dias e sem a nota da regra. */
    compact?: boolean
    /** Limite de 24 h do número na Meta (`useChannelLimit`): sem ele não há plano. */
    limit: { status: "loading" | "error" | "ready"; message?: string; onRetry?: () => void }
    /** Há data de início escolhida. */
    hasDate: boolean
}

function EmptyState({ icon: Icon, title, text, action }: { icon: typeof Users; title: string; text: string; action?: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
            <Icon className="h-8 w-8 text-muted-foreground/60" aria-hidden />
            <p className="text-sm font-medium">{title}</p>
            <p className="max-w-sm text-xs text-muted-foreground">{text}</p>
            {action}
        </div>
    )
}

/** Plano de envio dia a dia (FR-056): previsão de término, o que limita, indicadores e os dias. */
export function SchedulePlanView({ plan, total, porMinuto, onChooseDate, compact = false, limit, hasDate }: SchedulePlanViewProps) {
    const reduceMotion = useReducedMotion()
    const fade = { initial: reduceMotion ? false : { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 }, exit: reduceMotion ? undefined : { opacity: 0, y: -6 }, transition: { duration: 0.2 } } as const

    const state =
        limit.status === "error"
            ? "limit-error"
            : !hasDate
              ? "no-date"
              : limit.status === "loading" || !plan
                ? "limit-loading"
                : total === 0
                  ? "empty"
                  : plan.capacidadeDiaria <= 0
                    ? "no-capacity"
                    : "ready"
    const days = plan ? withAccumulated(plan.dias) : []

    return (
        <section aria-label="Plano de envio" className="space-y-4">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade} className="space-y-4">
                    {state === "limit-error" && (
                        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                            <span className="flex items-center gap-2">
                                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                                {limit.message ?? "Não foi possível obter o limite de 24 h do número de envio na Meta."} Sem ele não há previsão e a campanha não pode ser submetida.
                            </span>
                            {limit.onRetry && (
                                <Button size="sm" iconBefore="refresh-cw" onClick={limit.onRetry}>
                                    Tentar novamente
                                </Button>
                            )}
                        </div>
                    )}
                    {state === "limit-loading" && (
                        <div className="space-y-2" data-testid="plan-loading">
                            <Skeleton shape="rect" className="h-20" />
                            <div className="grid gap-2 sm:grid-cols-3">
                                <Skeleton shape="rect" className="h-20" />
                                <Skeleton shape="rect" className="h-20" />
                                <Skeleton shape="rect" className="h-20" />
                            </div>
                        </div>
                    )}
                    {state === "no-date" && (
                        <EmptyState
                            icon={CalendarPlus}
                            title="Sem data de início"
                            text="Escolha a data de início para ver em quantos dias a campanha termina."
                            action={
                                onChooseDate && (
                                    <Button size="sm" onClick={onChooseDate}>
                                        Escolher data
                                    </Button>
                                )
                            }
                        />
                    )}
                    {state === "empty" && <EmptyState icon={Users} title="Público vazio" text="Não há envios a planejar. Ajuste o segmento na etapa 1." />}
                    {state === "no-capacity" && (
                        <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> A janela escolhida não tem horário dentro do comercial (08:00–18:00). Ajuste o início e o fim.
                        </p>
                    )}
                    {state === "ready" && plan && (
                        <>
                            <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-muted/30 p-4">
                                <div className="flex items-start gap-3">
                                    <span className="rounded-full bg-primary/10 p-2 text-primary">
                                        <CalendarCheck2 className="h-5 w-5" aria-hidden />
                                    </span>
                                    <div>
                                        <p className="text-xs text-muted-foreground">Previsão de término</p>
                                        <p className="text-base font-semibold" data-testid="plan-finish">
                                            {plan.terminoPrevisto ? <span className="capitalize text-primary">{finishLabel(plan.terminoPrevisto)}</span> : "—"}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {total.toLocaleString("pt-BR")} {total === 1 ? "envio" : "envios"} em {plan.dias.length} {plan.dias.length === 1 ? "dia útil" : "dias úteis"}
                                        </p>
                                    </div>
                                </div>
                                <Lozenge appearance={plan.limitante === "limite_diario" ? "warning" : "neutral"} data-testid="plan-limit">
                                    {LIMIT_LABEL[plan.limitante]}
                                </Lozenge>
                            </div>
                            <PlanStats plan={plan} porMinuto={porMinuto} />
                            {!compact && <PlanDayList days={days} />}
                        </>
                    )}
                </motion.div>
            </AnimatePresence>
            {!compact && (
            <p className="text-xs text-muted-foreground">
                Sem fins de semana; envios só no horário comercial (08:00–18:00). Limite do canal: o do número de envio na Meta (destinatários distintos em 24 h).
            </p>
            )}
        </section>
    )
}
