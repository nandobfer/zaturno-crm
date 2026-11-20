"use client"

import { useId } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { addDays, format, parseISO, subYears } from "date-fns"
import { DatePicker } from "@/components/crm/date-picker"
import { FieldMessage } from "@/components/crm/field"
import { ToggleChip } from "@/features/campaigns/components/wizard/ToggleChip"
import { brasiliaDay } from "@/features/offers/constants"
import { UNCLOSED_PERIOD_SHORTCUTS, UNCLOSED_PERIOD_SHORTCUT_LABEL, type UnclosedPeriodShortcut } from "../constants"
import { unclosedPeriodSchema, type UnclosedPeriod } from "../schemas"

type Mode = "qualquer" | UnclosedPeriodShortcut | "entre"

interface UnclosedPeriodFieldProps {
    value: UnclosedPeriod | null | undefined
    onChange: (value: UnclosedPeriod | null) => void
    disabled?: boolean
}

const modeOf = (value: UnclosedPeriod | null | undefined): Mode => (value?.atalho ? value.atalho : value?.de || value?.ate ? "entre" : "qualquer")

/** Mensagem de cada campo de data, pelo mesmo schema da API. */
function periodIssues(value: UnclosedPeriod | null | undefined): Partial<Record<"de" | "ate", string>> {
    if (!value) return {}
    const parsed = unclosedPeriodSchema.safeParse(value)
    if (parsed.success) return {}
    const issues: Partial<Record<"de" | "ate", string>> = {}
    for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if ((field === "de" || field === "ate") && !issues[field]) issues[field] = issue.message
    }
    return issues
}

/**
 * Período da cotação (data do envio): Qualquer data, os atalhos relativos (calculados no dia do cálculo) ou
 * "Entre datas". Mesmo componente no Segmento, nos públicos prontos e na Lista do funil (GO-DEV-968).
 */
export function UnclosedPeriodField({ value, onChange, disabled }: UnclosedPeriodFieldProps) {
    const id = useId()
    const reduce = useReducedMotion()
    const mode = modeOf(value)
    const today = brasiliaDay(new Date())
    const issues = periodIssues(value)
    const bounds = { fromDate: subYears(parseISO(today), 5), toDate: parseISO(today) }

    const pick = (next: Mode) => {
        if (next === "qualquer") return onChange(null)
        if (next === "entre") return onChange({ atalho: null, de: format(addDays(parseISO(today), -30), "yyyy-MM-dd"), ate: today })
        onChange({ atalho: next, de: null, ate: null })
    }
    const setDate = (field: "de" | "ate", day: string) => onChange({ atalho: null, de: value?.de ?? null, ate: value?.ate ?? null, [field]: day || null })
    const dateField = (field: "de" | "ate", label: string) => (
        <div className="space-y-1.5">
            <label className="text-xs font-medium" htmlFor={`${id}-${field}`}>
                {label}
            </label>
            <DatePicker id={`${id}-${field}`} value={value?.[field] ?? ""} onChange={(day) => setDate(field, day)} {...bounds} inputDisabled={disabled} aria-invalid={Boolean(issues[field])} />
            <FieldMessage message={issues[field]} />
        </div>
    )
    const options: ReadonlyArray<{ value: Mode; label: string }> = [
        { value: "qualquer", label: "Qualquer data" },
        ...UNCLOSED_PERIOD_SHORTCUTS.map((shortcut) => ({ value: shortcut, label: UNCLOSED_PERIOD_SHORTCUT_LABEL[shortcut] })),
        { value: "entre", label: "Entre datas" },
    ]

    return (
        <div className="space-y-2" role="group" aria-labelledby={`${id}-label`}>
            <span className="text-sm font-medium leading-none" id={`${id}-label`}>
                Período da cotação
            </span>
            <div className="flex flex-wrap gap-2">
                {options.map((option) => (
                    <ToggleChip key={option.value} active={mode === option.value} disabled={disabled} onToggle={() => pick(option.value)}>
                        {option.label}
                    </ToggleChip>
                ))}
            </div>
            <AnimatePresence initial={false}>
                {mode === "entre" && (
                    <motion.div key="entre" initial={reduce ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={reduce ? undefined : { opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="grid grid-cols-1 gap-3 overflow-hidden pt-1 sm:grid-cols-2">
                        {dateField("de", "De")}
                        {dateField("ate", "Até")}
                    </motion.div>
                )}
            </AnimatePresence>
            <p className="text-xs text-muted-foreground" aria-live="polite">
                {mode === "qualquer" ? "Vale a data de envio da cotação, em qualquer data." : mode === "entre" ? "Vale a data de envio da cotação, entre as datas." : "Contado a partir de hoje: a lista muda de um dia para o outro."}
            </p>
        </div>
    )
}
