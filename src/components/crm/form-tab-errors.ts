import { useEffect, useRef } from "react"
import type { FieldErrors, FieldValues } from "react-hook-form"

interface UseFormTabErrorsOptions<T extends FieldValues, Tab extends string> {
    errors: FieldErrors<T>
    submitCount: number
    /** Abas com erro, na ordem em que aparecem. */
    tabsWithErrors: (errors: FieldErrors<T>) => Tab[]
    activeTab: Tab
    setActiveTab: (tab: Tab) => void
    /** Foco no primeiro campo com erro (`useErrorFocus`); espera a aba aparecer. */
    focusError: () => void
}

/**
 * Abas com erro (o ponto vermelho) e, a cada tentativa de salvar que falhou, abre a primeira aba
 * com erro (se a atual não tiver) e leva o foco ao primeiro campo com erro. Serve às abas do DS
 * (`zaturno/tabs`) e ao `FormTabTrigger` antigo (`ui/form-tabs`).
 */
export function useFormTabErrors<T extends FieldValues, Tab extends string>({ errors, submitCount, tabsWithErrors, activeTab, setActiveTab, focusError }: UseFormTabErrorsOptions<T, Tab>): Set<Tab> {
    const tabs = tabsWithErrors(errors)
    const handled = useRef(submitCount)
    const latest = useRef({ tabs, activeTab, setActiveTab, focusError })
    useEffect(() => {
        latest.current = { tabs, activeTab, setActiveTab, focusError }
    })

    useEffect(() => {
        if (submitCount <= handled.current) {
            handled.current = submitCount
            return
        }
        handled.current = submitCount
        const { tabs: current, activeTab: active, setActiveTab: open, focusError: focus } = latest.current
        if (!current.length) return
        if (!current.includes(active)) open(current[0]!)
        focus()
    }, [submitCount])

    return new Set(tabs)
}
