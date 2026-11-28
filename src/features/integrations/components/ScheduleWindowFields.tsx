"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import { DEFAULT_SCHEDULE_WINDOW, type Schedule } from "@/lib/integrations/schedule"

interface ScheduleWindowFieldsProps {
    value: Schedule
    onChange: (value: Schedule) => void
    disabled?: boolean
}

const CONTROL = "w-full min-w-0 sm:flex-1"
const CONNECTOR = "shrink-0 text-sm text-subtle"

/** Tira a janela do agendamento sem deixar `window: undefined` (o "Executar agora" compara por JSON). */
export function withoutWindow(schedule: Schedule): Schedule {
    const copy = { ...schedule }
    delete copy.window
    return copy
}

/**
 * "Limitar a uma janela de horário" (ZC-64): desligado por padrão; ligado, mostra "Das" e "Às" (24 h, Brasília).
 * As regras (ordem, intervalo menor que 24 h, horário dentro da janela) ficam em `validateSchedule`.
 */
export function ScheduleWindowFields({ value, onChange, disabled }: ScheduleWindowFieldsProps) {
    const range = value.window

    return (
        <div className="space-y-2">
            <Switch
                label="Limitar a uma janela de horário"
                checked={Boolean(range)}
                onCheckedChange={(checked) => onChange(checked ? ({ ...value, window: { ...DEFAULT_SCHEDULE_WINDOW } } as Schedule) : withoutWindow(value))}
                disabled={disabled}
            />
            <AnimatePresence initial={false}>
                {range && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="overflow-hidden"
                    >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center" data-testid="schedule-window-row">
                            <span className={CONNECTOR}>Das</span>
                            <TextField
                                label="Das"
                                isLabelHidden
                                type="time"
                                className={CONTROL}
                                value={range.start}
                                onChange={(event) => onChange({ ...value, window: { ...range, start: event.target.value } })}
                                disabled={disabled}
                            />
                            <span className={CONNECTOR}>às</span>
                            <TextField
                                label="Às"
                                isLabelHidden
                                type="time"
                                className={CONTROL}
                                value={range.end}
                                onChange={(event) => onChange({ ...value, window: { ...range, end: event.target.value } })}
                                disabled={disabled}
                            />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
