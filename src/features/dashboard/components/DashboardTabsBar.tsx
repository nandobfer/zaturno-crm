"use client"

import { useRef, type KeyboardEvent } from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import type { DashboardTab } from "../schemas"
import { TAB_LABEL } from "../utils/tabs"
import { dashboardTabGuideId, guideTarget } from "@/features/guides/catalog/targets"

interface DashboardTabsBarProps {
    tabs: readonly DashboardTab[]
    active: DashboardTab
    onSelect: (tab: DashboardTab) => void
}

/**
 * Barra de abas única para todos os papéis (a lista muda, o comportamento não). Padrão WAI-ARIA:
 * só a aba ativa entra no Tab; setas, Home e End navegam (dando a volta nas pontas).
 */
export function DashboardTabsBar({ tabs, active, onSelect }: DashboardTabsBarProps) {
    const refs = useRef<Array<HTMLButtonElement | null>>([])

    const move = (index: number) => {
        const target = tabs[index]
        if (!target) return
        onSelect(target)
        refs.current[index]?.focus()
    }

    const onKeyDown = (event: KeyboardEvent, index: number) => {
        const keys: Record<string, number> = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }
        if (!(event.key in keys)) return
        event.preventDefault()
        move(keys[event.key])
    }

    return (
        <div role="tablist" aria-label="Abas do dashboard" {...guideTarget("dashboard.abas")} className="flex gap-1 overflow-x-auto border-b">
            {tabs.map((tab, index) => {
                const selected = tab === active
                return (
                    <button
                        key={tab}
                        ref={(element) => {
                            refs.current[index] = element
                        }}
                        type="button"
                        role="tab"
                        id={`dashboard-tab-${tab}`}
                        {...guideTarget(dashboardTabGuideId(tab))}
                        aria-selected={selected}
                        aria-controls="dashboard-tabpanel"
                        tabIndex={selected ? 0 : -1}
                        onClick={() => onSelect(tab)}
                        onKeyDown={(event) => onKeyDown(event, index)}
                        className={cn(
                            "relative whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {TAB_LABEL[tab]}
                        {selected && <motion.span layoutId="dashboard-tab-underline" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
                    </button>
                )
            })}
        </div>
    )
}
