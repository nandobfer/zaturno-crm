"use client"

import Link from "next/link"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { badgeLabel } from "../../navigation"
import type { NavItemDef } from "../../types"
import { SidebarBadge } from "./SidebarBadge"
import { SidebarCompanyGlyph } from "./SidebarCompanyGlyph"
import { SidebarTooltip } from "./SidebarTooltip"
import { SIDEBAR_FOCUS_RING, sidebarItemVariants } from "./sidebar-styles"
import { menuItemGuideId } from "@/features/guides/catalog/targets"

interface SidebarNavItemProps {
    item: NavItemDef
    href: string
    active: boolean
    collapsed: boolean
    badgeCount: number
    reduceMotion: boolean
    onNavigate?: () => void
}

/**
 * Item do menu: movimento do Smart Desk (entra da esquerda, desliza 4px no hover, "afunda" no
 * clique) + anatomia do DS Zaturno; o ativo fica na cor da marca (#188) (ícone 20px, rótulo 14px,
 * `aria-current`, contador com texto para leitor de tela, foco visível, dica quando recolhido). Item de empresa
 * mostra o logo ou o ícone do cadastro (ZC-22).
 */
export function SidebarNavItem({ item, href, active, collapsed, badgeCount, reduceMotion, onNavigate }: SidebarNavItemProps) {
    const Icon = item.icon
    return (
        <li>
            <SidebarTooltip label={item.label} enabled={collapsed}>
                <Link
                    href={href}
                    onClick={onNavigate}
                    aria-label={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    data-guide={item.company ? undefined : menuItemGuideId(item.href)}
                    className={cn("block rounded-[4px]", SIDEBAR_FOCUS_RING)}
                >
                    <motion.div
                        variants={sidebarItemVariants}
                        initial="hidden"
                        animate="show"
                        whileHover={reduceMotion || collapsed ? undefined : { x: 4 }}
                        whileTap={{ scale: 0.98 }}
                        className={cn(
                            "relative flex w-full items-center gap-3 rounded-[6px] px-3 py-2 text-sm transition-colors",
                            active
                                ? "bg-[var(--crm-side-active-bg)] font-semibold text-[var(--crm-side-active-text)] shadow-sm"
                                : "text-[var(--crm-side-text)] hover:bg-[var(--crm-side-hover)] hover:text-[var(--crm-side-text-strong)]",
                            collapsed && "justify-center px-0 py-2.5",
                        )}
                    >
                        {item.company ? <SidebarCompanyGlyph company={item.company} /> : <Icon className="h-5 w-5 shrink-0" aria-hidden />}
                        {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                        {item.badge && <SidebarBadge count={badgeCount} label={badgeLabel(item.badge, badgeCount)} collapsed={collapsed} />}
                    </motion.div>
                </Link>
            </SidebarTooltip>
        </li>
    )
}
