"use client"

import { usePathname } from "next/navigation"
import { motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { activeItem, visibleAreas, visibleSections } from "../navigation"
import type { NavAreaDef, NavBadges, NavSectionDef } from "../types"
import type { ShellArea } from "../utils/route-permissions"
import { closedSectionsKey, useNavSectionsState } from "../hooks/useNavSectionsState"
import { useNavArea } from "../hooks/useNavArea"
import { SidebarAreaSwitcher } from "./sidebar/SidebarAreaSwitcher"
import { SidebarNavSection } from "./sidebar/SidebarNavSection"
import { SidebarNavItem } from "./sidebar/SidebarNavItem"
import { SidebarFooter } from "./sidebar/SidebarFooter"
import { SIDEBAR_FOCUS_RING } from "./sidebar/sidebar-styles"
import { menuSectionGuideId } from "@/features/guides/catalog/targets"

/** Larguras do menu (#188): expandido e trilho de ícones. */
export const SIDEBAR_WIDTH = 240
export const SIDEBAR_RAIL_WIDTH = 64

interface AppSidebarProps {
    /** Parte do sistema: separa as seções recolhidas e a área lembrada de cada uma. */
    scope: ShellArea
    sections: readonly NavSectionDef[]
    /** Áreas do menu (seletor no topo). Ausente = menu sem áreas. */
    areas?: readonly NavAreaDef[]
    /** Prefixo das rotas (ex.: `/acme`); vazio no hub e na administração. */
    basePath: string
    /** Nome do menu para leitor de tela (um diferente por área). */
    navLabel: string
    collapsed: boolean
    canCollapse: boolean
    onToggleCollapsed: () => void
    onNavigate?: () => void
    /** Na gaveta (mobile): mostra o botão "Fechar menu". */
    onClose?: () => void
    badges?: NavBadges
}

/**
 * Menu lateral da moldura (#188), no padrão SideNavigation do DS Zaturno: áreas no topo, seções recolhíveis
 * com a soma dos contadores, um só item ativo, esqueleto anunciado, trilho de 64px e, no rodapé, o tema e
 * "Recolher menu". As cores seguem o tema da pessoa (`.crm-sidebar`, crm.css).
 */
export function AppSidebar({ scope, sections, areas = [], basePath, navLabel, collapsed, canCollapse, onToggleCollapsed, onNavigate, onClose, badges }: AppSidebarProps) {
    const pathname = usePathname()
    const reduceMotion = useReducedMotion() ?? false
    const { canAny, isLoading } = usePermissions()

    const visible = visibleSections(sections, canAny)
    const shownAreas = visibleAreas(areas, visible)
    const current = activeItem(visible, basePath, pathname)
    const currentSection = visible.find((section) => current && section.items.includes(current))
    const area = useNavArea(shownAreas, currentSection?.area, `crm-sidebar-area-${scope}`)
    const sectionsOfArea = shownAreas.length > 0 ? visible.filter((section) => section.area === area.active) : visible
    const sectionsState = useNavSectionsState(currentSection?.id, closedSectionsKey(scope))
    const countOf = (badge?: keyof NavBadges) => (badge ? (badges?.[badge] ?? 0) : 0)

    return (
        <motion.aside
            data-testid="app-sidebar"
            initial={false}
            animate={{ width: collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: "easeOut" }}
            // Gaveta do celular (fixa na borda): o fundo vai até a borda e o conteúdo fica fora do notch e da barra de gestos.
            className={cn("crm-sidebar flex h-full shrink-0 flex-col overflow-hidden border-r border-[var(--crm-side-border)]", onClose && "safe-area-y safe-area-l")}
        >
            {onClose && (
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--crm-side-border)] px-3">
                    <span className="text-sm font-semibold">{navLabel}</span>
                    <button
                        type="button"
                        onClick={onClose}
                        className={cn("rounded-[4px] p-1.5 text-[var(--crm-side-text)] transition-colors hover:bg-[var(--crm-side-hover)] hover:text-[var(--crm-side-text-strong)]", SIDEBAR_FOCUS_RING)}
                        aria-label="Fechar menu"
                        title="Fechar menu"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}

            {!isLoading && shownAreas.length >= 2 && <SidebarAreaSwitcher areas={shownAreas} active={area.active} onPick={area.pick} collapsed={collapsed} />}

            {isLoading ? (
                <nav aria-label={navLabel} aria-busy="true" className="min-h-0 flex-1 space-y-1 overflow-hidden px-2 py-3">
                    {Array.from({ length: 6 }).map((_, index) => (
                        <div key={index} className="mx-1 h-9 animate-pulse rounded-[6px] bg-[var(--crm-side-muted)] motion-reduce:animate-none" aria-hidden />
                    ))}
                    <span className="sr-only">Carregando menu</span>
                </nav>
            ) : (
                <nav aria-label={navLabel} className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-2 py-3">
                    {sectionsOfArea.map((section) => (
                        <SidebarNavSection
                            key={section.id}
                            label={section.label}
                            badgeTotal={section.items.reduce((sum, item) => sum + countOf(item.badge), 0)}
                            open={sectionsState.isOpen(section.id)}
                            collapsed={collapsed}
                            reduceMotion={reduceMotion}
                            onToggle={() => sectionsState.toggle(section.id)}
                            guide={menuSectionGuideId(section.id)}
                        >
                            {section.items.map((item) => (
                                <SidebarNavItem
                                    key={item.href}
                                    item={item}
                                    href={`${basePath}${item.href}`}
                                    active={item === current}
                                    collapsed={collapsed}
                                    badgeCount={countOf(item.badge)}
                                    reduceMotion={reduceMotion}
                                    onNavigate={onNavigate}
                                />
                            ))}
                        </SidebarNavSection>
                    ))}
                </nav>
            )}

            <SidebarFooter collapsed={collapsed} canCollapse={canCollapse} onToggleCollapsed={onToggleCollapsed} />
        </motion.aside>
    )
}
