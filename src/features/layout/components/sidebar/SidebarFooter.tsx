"use client"

import { Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react"
import { cn } from "@/lib/utils"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { ThemeMode } from "@/lib/zaturno/theme-mode"
import { useThemeMode } from "../../hooks/useThemeMode"
import { SidebarTooltip } from "./SidebarTooltip"
import { SIDEBAR_FOCUS_RING } from "./sidebar-styles"

export const THEME_LABELS: Record<ThemeMode, string> = { default: "Padrão", light: "Claro", dark: "Escuro" }
const THEME_ICONS = { default: Monitor, light: Sun, dark: Moon } as const

interface SidebarFooterProps {
    collapsed: boolean
    /** Só no computador: o menu recolhe em trilho de ícones. */
    canCollapse: boolean
    onToggleCollapsed: () => void
}

const footerButton = cn(
    "flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-sm text-[var(--crm-side-text)] transition-colors hover:bg-[var(--crm-side-hover)] hover:text-[var(--crm-side-text-strong)]",
    SIDEBAR_FOCUS_RING,
)

/**
 * Rodapé do menu (#188): o tema da pessoa ("TEMA" + Padrão/Claro/Escuro; no trilho, um botão só que passa
 * para o próximo) e "Recolher menu"/"Expandir menu". Sair fica no menu do usuário, na barra superior.
 */
export function SidebarFooter({ collapsed, canCollapse, onToggleCollapsed }: SidebarFooterProps) {
    const { mode, setMode, modes } = useThemeMode()
    const next = modes[(modes.indexOf(mode) + 1) % modes.length] ?? mode
    const ThemeIcon = THEME_ICONS[mode]

    return (
        <div className="shrink-0 space-y-2 border-t border-[var(--crm-side-border)] p-2">
            {collapsed ? (
                <SidebarTooltip label={`Tema: ${THEME_LABELS[mode]}`} enabled>
                    <button type="button" onClick={() => setMode(next)} aria-label={`Tema: ${THEME_LABELS[mode]}. Trocar para ${THEME_LABELS[next]}`} className={cn(footerButton, "justify-center px-0")}>
                        <ThemeIcon className="h-5 w-5 shrink-0" aria-hidden />
                    </button>
                </SidebarTooltip>
            ) : (
                <div className="crm-side-tokens space-y-1.5 px-1">
                    <p id="sidebar-theme-label" className="px-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--crm-side-heading)]">
                        Tema
                    </p>
                    <OptionTabs aria-labelledby="sidebar-theme-label" size="xs" options={modes.map((value) => ({ value, label: THEME_LABELS[value] }))} value={mode} onChange={setMode} />
                </div>
            )}
            {canCollapse && (
                <SidebarTooltip label="Expandir menu" enabled={collapsed}>
                    <button
                        type="button"
                        onClick={onToggleCollapsed}
                        aria-label={collapsed ? "Expandir menu" : undefined}
                        aria-expanded={!collapsed}
                        className={cn(footerButton, collapsed && "justify-center px-0")}
                    >
                        {collapsed ? <PanelLeftOpen className="h-5 w-5 shrink-0" aria-hidden /> : <PanelLeftClose className="h-5 w-5 shrink-0" aria-hidden />}
                        {!collapsed && <span>Recolher menu</span>}
                    </button>
                </SidebarTooltip>
            )}
        </div>
    )
}
