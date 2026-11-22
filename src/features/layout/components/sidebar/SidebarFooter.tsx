"use client"

import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { cn } from "@/lib/utils"
import { SidebarTooltip } from "./SidebarTooltip"
import { SIDEBAR_FOCUS_RING } from "./sidebar-styles"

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
 * Rodapé do menu (#188): só "Recolher menu"/"Expandir menu", no computador; no celular não há rodapé. O tema da
 * pessoa fica no menu do usuário, na barra superior (ZC-18), assim como o Sair.
 */
export function SidebarFooter({ collapsed, canCollapse, onToggleCollapsed }: SidebarFooterProps) {
    if (!canCollapse) return null

    return (
        <div className="shrink-0 border-t border-[var(--crm-side-border)] p-2">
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
        </div>
    )
}
