"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Select } from "@/components/zaturno/select"
import { TextField } from "@/components/zaturno/text-field"
import { cn } from "@/lib/zaturno/utils"
import {
    describeSchedule,
    SCHEDULE_TYPE_LABELS,
    validateSchedule,
    WEEKDAY_SHORT_LABELS,
    type Schedule,
    type ScheduleType,
} from "@/lib/integrations/schedule"
import { ScheduleWindowFields } from "./ScheduleWindowFields"

interface ScheduleEditorProps {
    value: Schedule
    onChange: (value: Schedule) => void
    disabled?: boolean
}

type IntervalUnit = "minutes" | "hours"

/** Troca de tipo preservando o horário já escolhido, quando houver. */
export function switchScheduleType(current: Schedule, type: ScheduleType): Schedule {
    const time = "time" in current ? current.time : "08:00"
    // A janela de horário (ZC-64) acompanha a troca; sem janela, a chave não aparece.
    const range = current.window ? { window: current.window } : {}
    switch (type) {
        case "interval":
            return { type, minutes: current.type === "interval" ? minutesOf(current) : 60, ...range }
        case "daily":
            return { type, time, ...range }
        case "weekly":
            return { type, days: current.type === "weekly" ? current.days : [1, 2, 3, 4, 5], time, ...range }
        case "monthly":
            return { type, day: current.type === "monthly" ? current.day : 1, time, ...range }
    }
}

/** Controle da linha de agendamento: ocupa a largura disponível, dividida com os vizinhos. */
export const CONTROL = "w-full min-w-0 sm:flex-1"
const CONNECTOR = "shrink-0 text-sm text-subtle"

const SCHEDULE_TYPE_OPTIONS = (Object.keys(SCHEDULE_TYPE_LABELS) as ScheduleType[]).map((type) => ({ value: type, label: SCHEDULE_TYPE_LABELS[type] }))
const UNIT_OPTIONS = [
    { value: "minutes", label: "minutos" },
    { value: "hours", label: "horas" },
]

const fieldMotion = {
    initial: { opacity: 0, height: 0 },
    animate: { opacity: 1, height: "auto" },
    exit: { opacity: 0, height: 0 },
    transition: { duration: 0.2, ease: "easeOut" },
} as const

/** Editor amigável de agendamento — sem expressão cron. Horários em Brasília. */
/** Intervalo em minutos (as rotinas em segundos, só da tela de Crons, contam como o minuto acima). */
function minutesOf(value: Extract<Schedule, { type: "interval" }>): number {
    return "minutes" in value ? value.minutes : Math.max(1, Math.ceil(value.seconds / 60))
}

export function ScheduleEditor({ value, onChange, disabled }: ScheduleEditorProps) {
    const error = validateSchedule(value)
    const intervalUnit: IntervalUnit = value.type === "interval" && minutesOf(value) % 60 === 0 ? "hours" : "minutes"

    return (
        <div className="space-y-3">
            {/* Controles dividem a linha em partes iguais; conectores ("às", "no dia") só o tamanho do texto. */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center" data-testid="schedule-row">
                <Select
                    label="Frequência"
                    isLabelHidden
                    className={CONTROL}
                    options={SCHEDULE_TYPE_OPTIONS}
                    value={value.type}
                    onValueChange={(type) => onChange(switchScheduleType(value, type as ScheduleType))}
                    disabled={disabled}
                />

                {value.type === "interval" && (
                    <>
                        <TextField
                            label="Intervalo"
                            isLabelHidden
                            type="number"
                            min={1}
                            className={CONTROL}
                            value={intervalUnit === "hours" ? minutesOf(value) / 60 : minutesOf(value)}
                            onChange={(event) => {
                                const n = Math.max(1, Math.floor(Number(event.target.value) || 1))
                                onChange({ type: "interval", ...(value.window ? { window: value.window } : {}), minutes: intervalUnit === "hours" ? n * 60 : n })
                            }}
                            disabled={disabled}
                        />
                        <Select
                            label="Unidade"
                            isLabelHidden
                            className={CONTROL}
                            options={UNIT_OPTIONS}
                            value={intervalUnit}
                            onValueChange={(unit) => {
                                const amount = intervalUnit === "hours" ? minutesOf(value) / 60 : minutesOf(value)
                                onChange({ type: "interval", ...(value.window ? { window: value.window } : {}), minutes: unit === "hours" ? Math.max(1, Math.round(amount)) * 60 : Math.max(1, Math.round(amount)) })
                            }}
                            disabled={disabled}
                        />
                    </>
                )}

                {value.type === "monthly" && (
                    <>
                        <span className={CONNECTOR}>no dia</span>
                        <TextField
                            label="Dia do mês"
                            isLabelHidden
                            type="number"
                            min={1}
                            max={31}
                            className={CONTROL}
                            value={value.day}
                            onChange={(event) =>
                                onChange({ ...value, day: Math.min(31, Math.max(1, Math.floor(Number(event.target.value) || 1))) })
                            }
                            disabled={disabled}
                        />
                    </>
                )}

                {"time" in value && (
                    <>
                        <span className={CONNECTOR}>às</span>
                        <TextField
                            label="Horário"
                            isLabelHidden
                            type="time"
                            className={CONTROL}
                            value={value.time}
                            onChange={(event) => onChange({ ...value, time: event.target.value })}
                            disabled={disabled}
                        />
                    </>
                )}
            </div>

            <AnimatePresence initial={false}>
                {value.type === "weekly" && (
                    <motion.div {...fieldMotion} className="overflow-hidden">
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">
                            {WEEKDAY_SHORT_LABELS.map((label, day) => {
                                const active = value.days.includes(day)
                                return (
                                    <motion.button
                                        key={label}
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        aria-pressed={active}
                                        disabled={disabled}
                                        onClick={() =>
                                            onChange({
                                                ...value,
                                                days: active ? value.days.filter((d) => d !== day) : [...value.days, day].sort((a, b) => a - b),
                                            })
                                        }
                                        className={cn(
                                            "h-8 min-w-11 rounded-full border px-3 text-xs font-medium transition-colors",
                                            active ? "border-brand bg-brand-bold text-inverse" : "border-input bg-surface-raised hover:bg-neutral-subtle-hovered",
                                        )}
                                    >
                                        {label}
                                    </motion.button>
                                )
                            })}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            <ScheduleWindowFields value={value} onChange={onChange} disabled={disabled} />

            <AnimatePresence mode="wait" initial={false}>
                <motion.p
                    key={error ?? describeSchedule(value)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className={cn("text-xs", error ? "text-danger" : "text-subtle")}
                >
                    {error ?? `${describeSchedule(value)} (horário de Brasília)`}
                </motion.p>
            </AnimatePresence>
        </div>
    )
}
