"use client"

import { useRef, type KeyboardEvent } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { cn } from "@/lib/utils"
import type { NavAreaDef } from "../../types"
import { SidebarTooltip } from "./SidebarTooltip"
import { SIDEBAR_FOCUS_RING } from "./sidebar-styles"
import { menuAreaGuideId } from "@/features/guides/catalog/targets"

interface SidebarAreaSwitcherProps {
    areas: readonly NavAreaDef[]
    active: string | null
    onPick: (id: string) => void
    collapsed: boolean
}

/**
 * Seletor de áreas no topo do menu (#188): barra de botões de ícone com largura fixa (o nome vai na dica) e a
 * escolhida em `aria-pressed` — escolher só troca os itens do menu, sem navegar. Setas passam de área (e já
 * mostram a área), Home/End vão às pontas; só a escolhida entra no Tab. Expandido, "ÁREA" em cima e o nome da área
 * escolhida embaixo; no trilho, só os ícones empilhados.
 */
export function SidebarAreaSwitcher({ areas, active, onPick, collapsed }: SidebarAreaSwitcherProps) {
    const reduceMotion = useReducedMotion()
    const refs = useRef<Array<HTMLButtonElement | null>>([])
    const current = areas.find((area) => area.id === active)

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const last = areas.length - 1
        const keys: Record<string, number> = {
            ArrowRight: index === last ? 0 : index + 1,
            ArrowDown: index === last ? 0 : index + 1,
            ArrowLeft: index === 0 ? last : index - 1,
            ArrowUp: index === 0 ? last : index - 1,
            Home: 0,
            End: last,
        }
        const target = keys[event.key]
        if (target === undefined) return
        event.preventDefault()
        onPick(areas[target]!.id)
        refs.current[target]?.focus()
    }

    const tabs = (
        <div
            role="toolbar"
            aria-label="Áreas do menu"
            aria-orientation={collapsed ? "vertical" : "horizontal"}
            className={cn("flex gap-1 rounded-[8px] bg-[var(--crm-side-well)] p-1", collapsed && "flex-col")}
        >
            {areas.map((area, index) => {
                const Icon = area.icon
                const selected = area.id === active
                return (
                    <SidebarTooltip key={area.id} label={area.label} enabled side={collapsed ? "right" : "bottom"}>
                        <button
                            ref={(node) => {
                                refs.current[index] = node
                            }}
                            type="button"
                            aria-pressed={selected}
                            aria-label={area.label}
                            data-guide={menuAreaGuideId(area.id)}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => onPick(area.id)}
                            onKeyDown={(event) => onKeyDown(event, index)}
                            className={cn(
                                // No trilho a coluna não tem altura: `flex-1` zeraria a altura do botão.
                                "flex min-w-0 items-center justify-center rounded-[6px] transition-colors",
                                collapsed ? "h-9 w-full" : "h-8 flex-1",
                                selected
                                    ? "bg-[var(--crm-side-active-bg)] text-[var(--crm-side-active-text)]"
                                    : "text-[var(--crm-side-text)] hover:bg-[var(--crm-side-hover)] hover:text-[var(--crm-side-text-strong)]",
                                SIDEBAR_FOCUS_RING,
                            )}
                        >
                            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                        </button>
                    </SidebarTooltip>
                )
            })}
        </div>
    )

    if (collapsed) return <div className="shrink-0 border-b border-[var(--crm-side-border)] p-2">{tabs}</div>

    return (
        <div className="shrink-0 space-y-2 border-b border-[var(--crm-side-border)] px-3 py-3">
            <p aria-hidden className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--crm-side-heading)]">
                Área
            </p>
            {tabs}
            <AnimatePresence mode="wait" initial={false}>
                <motion.p
                    key={current?.id}
                    aria-hidden
                    initial={{ opacity: 0, y: reduceMotion ? 0 : -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="truncate text-sm font-semibold text-[var(--crm-side-text-strong)]"
                >
                    {current?.label}
                </motion.p>
            </AnimatePresence>
        </div>
    )
}
