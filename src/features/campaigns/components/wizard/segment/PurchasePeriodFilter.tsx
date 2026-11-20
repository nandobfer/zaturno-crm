"use client"

import { useId } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { format, parseISO } from "date-fns"
import { DatePicker } from "@/components/crm/date-picker"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FieldMessage } from "@/components/crm/field"
import type { PurchasePeriodInput } from "../../../schemas"
import {
    PURCHASE_PERIOD_MODE_LABEL,
    PURCHASE_PERIOD_SHORTCUT_LABEL,
    earliestDay,
    purchasePeriodIssues,
    purchasePeriodSentence,
    resolveShortcut,
    shortcutsFor,
    todayBrasilia,
    type PurchasePeriodMode,
    type PurchasePeriodShortcut,
} from "../../../utils/purchase-period"
import { ToggleChip } from "../ToggleChip"

type Tab = "qualquer" | PurchasePeriodMode

const TABS: ReadonlyArray<{ value: Tab; label: string; disabled?: boolean; title?: string }> = [
    { value: "qualquer", label: "Qualquer data" },
    { value: "comprou_entre", label: PURCHASE_PERIOD_MODE_LABEL.comprou_entre },
    { value: "sem_compra_desde", label: PURCHASE_PERIOD_MODE_LABEL.sem_compra_desde },
    { value: "ultima_compra_entre", label: PURCHASE_PERIOD_MODE_LABEL.ultima_compra_entre },
]

interface PurchasePeriodFilterProps {
    value: PurchasePeriodInput | null | undefined
    onChange: (value: PurchasePeriodInput | null) => void
    /** Motivo de "Comprou entre" indisponível (sem histórico de compras); `null` = disponível. */
    comprouEntreIndisponivel?: string | null
    /** Público pronto: o atalho fica relativo (as datas são calculadas ao aplicar). */
    relative?: boolean
    disabled?: boolean
}

/** Filtro "Período de compra" (#197): abas, datas, atalhos que preenchem as datas e a frase de quem entra. */
export function PurchasePeriodFilter({ value, onChange, comprouEntreIndisponivel = null, relative = false, disabled }: PurchasePeriodFilterProps) {
    const id = useId()
    const reduce = useReducedMotion()
    const today = todayBrasilia()
    const tab: Tab = value?.modo ?? "qualquer"
    const since = tab === "sem_compra_desde"
    const relativeShortcut = relative && Boolean(value?.atalho)
    const issues = value && !relativeShortcut ? purchasePeriodIssues(value, today) : []
    const issueFor = (field: "de" | "ate") => (value?.[field] || field === "de" ? issues.find((issue) => issue.field === field)?.message : undefined)
    const tabs = TABS.map((option) => (option.value === "comprou_entre" && comprouEntreIndisponivel ? { ...option, disabled: true, title: comprouEntreIndisponivel } : option))

    const pick = (atalho: PurchasePeriodShortcut) => {
        if (!value) return
        if (relative) return onChange({ modo: value.modo, atalho, de: null, ate: null })
        const { de, ate } = resolveShortcut(atalho, today)
        onChange({ modo: value.modo, atalho, de, ate: since ? null : ate })
    }
    const setDate = (field: "de" | "ate", day: string) => value && onChange({ ...value, [field]: day || null, atalho: null })
    const bounds = { fromDate: parseISO(earliestDay(today)), toDate: parseISO(today) }
    const dateField = (field: "de" | "ate", label: string) => (
        <div className="space-y-1.5">
            <label className="text-xs font-medium" htmlFor={`${id}-${field}`}>
                {label}
            </label>
            <DatePicker id={`${id}-${field}`} value={value?.[field] ?? ""} onChange={(day) => setDate(field, day)} {...bounds} inputDisabled={disabled} aria-invalid={Boolean(issueFor(field))} />
            <FieldMessage message={issueFor(field)} />
        </div>
    )
    const shortcuts = value && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Atalhos do período">
            {shortcutsFor(value.modo).map((atalho) => (
                <ToggleChip key={atalho} active={value.atalho === atalho} disabled={disabled} onToggle={() => pick(atalho)}>
                    {PURCHASE_PERIOD_SHORTCUT_LABEL[atalho]}
                </ToggleChip>
            ))}
        </div>
    )

    return (
        <div className="space-y-2">
            <span className="text-sm font-medium leading-none" id={`${id}-label`}>
                Período de compra
            </span>
            <OptionTabs aria-labelledby={`${id}-label`} options={tabs} value={tab} onChange={(next) => onChange(next === "qualquer" ? null : { modo: next, de: null, ate: null, atalho: null })} disabled={disabled} className="w-full" />
            {comprouEntreIndisponivel && <p className="text-xs text-muted-foreground">“Comprou entre” usa o histórico de compras. {comprouEntreIndisponivel}</p>}
            <AnimatePresence initial={false} mode="wait">
                {value && (
                    <motion.div
                        key={value.modo}
                        initial={reduce ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={reduce ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="space-y-2 overflow-hidden pt-1"
                    >
                        {since ? (
                            <>
                                {shortcuts}
                                {!relativeShortcut && dateField("de", "Ou escolha a data")}
                            </>
                        ) : (
                            <>
                                {!relativeShortcut && (
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        {dateField("de", "De")}
                                        {dateField("ate", "Até")}
                                    </div>
                                )}
                                {shortcuts}
                            </>
                        )}
                        <p className="text-xs text-muted-foreground" aria-live="polite">
                            {relativeShortcut ? (
                                "As datas são calculadas no dia em que o público pronto é aplicado."
                            ) : since && value.de ? (
                                <>
                                    Entra quem já comprou, mas não compra desde <strong className="font-semibold text-foreground">{format(parseISO(value.de), "dd/MM/yyyy")}</strong>.
                                </>
                            ) : (
                                purchasePeriodSentence(value)
                            )}
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
