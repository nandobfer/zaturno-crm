"use client"

import { Suspense, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { PAGE_GUTTER_X } from "@/components/crm/page-gutter"
import { cn } from "@/lib/utils"
import { AppSidebar, SIDEBAR_WIDTH } from "./AppSidebar"
import { NavigationGuardProvider } from "./NavigationGuardProvider"
import { RouteGuard } from "./RouteGuard"
import { SwitchViewContext } from "./switch-view-context"
import { ShellBreadcrumb, ShellTrailContext, type ShellTrail } from "./ShellBreadcrumb"
import { TopBar, type TopBarCompany } from "./topbar/TopBar"
import { useSidebarState } from "../hooks/useSidebarState"
import { useDrawerFocus } from "../hooks/useDrawerFocus"
import { useToastTopOffset } from "../hooks/useToastTopOffset"
import { activeItem, isActiveHref } from "../navigation"
import type { NavAreaDef, NavBadges, NavSectionDef } from "../types"
import type { ShellArea } from "../utils/route-permissions"
import { RealtimeStatusBanner } from "@/lib/pusher/RealtimeStatusBanner"
import { ViewAsBanner } from "@/features/view-as/components/ViewAsBanner"
import { ViewAsSelector } from "@/features/view-as/components/ViewAsSelector"
import { useViewAsShell } from "@/features/view-as/hooks/useViewAsShell"
import { AssistantFab } from "@/features/assistant/components/AssistantFab"
import { AssistantUiProvider } from "@/features/assistant/components/AssistantUiProvider"
import { AgentHighlight } from "@/features/guides/components/host/AgentHighlight"
import { GuideHost } from "@/features/guides/components/host/GuideHost"
import { GuideSelectionMode } from "@/features/guides/components/selection/GuideSelectionMode"
import { screenKeyOf } from "@/features/guides/utils/route-match"

interface AppShellProps {
    area: ShellArea
    /** Chave das preferências do menu (seções abertas/fechadas); padrão: a área. O menu único fora do CRM usa uma só. */
    menuScope?: ShellArea
    sections: readonly NavSectionDef[]
    /** Áreas do menu (seletor no topo do menu lateral). */
    areas?: readonly NavAreaDef[]
    basePath: string
    /** Nome do menu para leitor de tela ("Menu principal", "Menu da administração"). */
    navLabel: string
    /** CRM aberto: selo e seletor de CRM na barra superior e o caminho no topo da tela. */
    company?: TopBarCompany
    /** Fora de um CRM, o segundo item do caminho no topo da tela (ex.: "Administração"). Sem ele e sem CRM, não há caminho. */
    trailRoot?: { label: string; href: string }
    /** Início do CRM aberto no caminho do topo (`/{slug}`); o aviso sem permissão calcula a primeira tela permitida. */
    homeHref: string
    badges?: NavBadges
    /** Sino dos alertas na barra superior (só no CRM). */
    notifications?: ReactNode
    /** Faixa logo abaixo da simulação, dentro do topo medido (ex.: aviso de consumo do plano, ZC-12). */
    banner?: ReactNode
    /**
     * Rotas (relativas a `basePath`) em tela cheia: menu recolhido ao entrar e conteúdo
     * sem padding nem rolagem da casca (a própria tela rola por painel, ex.: atendimento).
     */
    immersiveHrefs?: readonly string[]
    children: ReactNode
}

/**
 * Moldura única do hub, dos CRMs e da administração (#188): barra superior neutra de 64px em toda a largura,
 * menu lateral por áreas (trilho de 64px no computador, gaveta de 240px abaixo de 1024px) e o conteúdo (num CRM,
 * com o caminho no topo) com transição de página (Framer Motion, respeitando movimento reduzido) e o rodapé "ZATURNO · {ano}". Segue o
 * Shell do DS Zaturno: "Pular para o conteúdo" como primeiro foco; a gaveta fecha com Esc/fundo/link, devolve o
 * foco ao botão de menu e deixa o resto da tela inerte enquanto aberta.
 */
export function AppShell({ area, menuScope = area, sections, areas, basePath, navLabel, company, trailRoot, homeHref, badges, notifications, banner, immersiveHrefs = [], children }: AppShellProps) {
    const pathname = usePathname()
    const reduceMotion = useReducedMotion()
    const immersive = immersiveHrefs.some((href) => isActiveHref(pathname, `${basePath}${href}`))
    const sidebar = useSidebarState(immersive)
    const current = activeItem(sections, basePath, pathname)
    const drawerId = useId()
    const drawerRef = useRef<HTMLDivElement>(null)
    const menuButtonRef = useRef<HTMLButtonElement>(null)
    const topBarRef = useRef<HTMLDivElement>(null)
    useToastTopOffset(topBarRef)
    const drawerOpen = !sidebar.isDesktop && sidebar.mobileOpen
    const viewAs = useViewAsShell()
    const [pageTrail, setPageTrail] = useState<ShellTrail | null>(null)
    const { setOpen: setViewAsOpen } = viewAs.menu
    const openViewAs = useCallback(() => setViewAsOpen(true), [setViewAsOpen])
    const switchView = viewAs.canSimulate ? openViewAs : null

    const { closeMobile } = sidebar
    const closeDrawer = useCallback(() => {
        closeMobile()
        // O botão fica na área inerte enquanto a gaveta está aberta: o foco volta no quadro seguinte.
        requestAnimationFrame(() => menuButtonRef.current?.focus())
    }, [closeMobile])
    useDrawerFocus(drawerOpen, closeDrawer, drawerRef)
    // Como no Opex (ZC-59): a gaveta fecha a cada troca de rota — o voltar do aparelho com ela aberta não a deixa por
    // cima da tela anterior, e links fora do menu (sem `onNavigate`) também a fecham.
    useEffect(() => {
        closeMobile()
    }, [pathname, closeMobile])

    const sidebarNode = (
        <AppSidebar
            scope={menuScope}
            sections={sections}
            areas={areas}
            basePath={basePath}
            navLabel={navLabel}
            collapsed={sidebar.collapsed}
            canCollapse={sidebar.isDesktop}
            onToggleCollapsed={sidebar.toggleCollapsed}
            onNavigate={sidebar.isDesktop ? undefined : closeMobile}
            onClose={sidebar.isDesktop ? undefined : closeDrawer}
            badges={badges}
        />
    )
    const currentHref = current ? `${basePath}${current.href}` : null
    const breadcrumbRoot = company ? { label: company.name, href: homeHref } : trailRoot
    const page = current && currentHref ? { title: current.title, href: currentHref, isDetail: pathname !== currentHref } : undefined

    return (
        <AssistantUiProvider>
        <NavigationGuardProvider>
            {/* `safe-area` (ZC-49): no app instalado, a moldura fica fora do notch e da barra de gestos; o fundo continua até a borda. */}
            <div className="flex h-dvh flex-col overflow-hidden bg-background safe-area">
                <a
                    href="#main-content"
                    className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
                >
                    Pular para o conteúdo
                </a>

                {/* Topo medido para os avisos começarem abaixo da barra (useToastTopOffset). */}
                <div ref={topBarRef} inert={drawerOpen} data-testid="app-top-bar" className="shrink-0">
                    <ViewAsBanner needsBranch={viewAs.needsBranch} onChooseBranch={viewAs.chooseBranch} />
                    {banner}
                    <TopBar
                        company={company}
                        menuButtonRef={menuButtonRef}
                        onOpenMenu={sidebar.openMobile}
                        menuOpen={drawerOpen}
                        menuId={drawerId}
                        actions={viewAs.canSimulate ? <ViewAsSelector menu={viewAs.menu} currentSlug={viewAs.currentSlug} /> : undefined}
                        notifications={notifications}
                    />
                </div>

                <div className="flex min-h-0 flex-1">
                    {/* Escondido por CSS abaixo de 1024px: no celular a página já abre sem o menu, antes do JavaScript. */}
                    {sidebar.isDesktop && <div className="hidden h-full lg:flex">{sidebarNode}</div>}

                    <AnimatePresence>
                        {drawerOpen && (
                            <>
                                <motion.div
                                    aria-hidden
                                    data-testid="sidebar-drawer-backdrop"
                                    onClick={closeDrawer}
                                    className="fixed inset-0 z-40 bg-black/40"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                />
                                <motion.div
                                    ref={drawerRef}
                                    id={drawerId}
                                    role="dialog"
                                    aria-modal="true"
                                    aria-label={navLabel}
                                    className="fixed inset-y-0 left-0 z-50"
                                    initial={{ x: reduceMotion ? 0 : -SIDEBAR_WIDTH }}
                                    animate={{ x: 0 }}
                                    exit={{ x: reduceMotion ? 0 : -SIDEBAR_WIDTH }}
                                    transition={{ duration: 0.22, ease: "easeOut" }}
                                >
                                    {sidebarNode}
                                </motion.div>
                            </>
                        )}
                    </AnimatePresence>

                    <div inert={drawerOpen} className="flex min-w-0 flex-1 flex-col">
                        <RealtimeStatusBanner />

                        <AnimatePresence mode="wait" initial={false}>
                            <motion.main
                                // Por tela, não por caminho: trocar de aba (ZC-27) muda o caminho sem remontar a página.
                                key={screenKeyOf(pathname)}
                                id="main-content"
                                tabIndex={-1}
                                data-dashboard-content=""
                                initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: reduceMotion ? 0 : -6 }}
                                transition={{ duration: 0.2, ease: "easeOut" }}
                                className={
                                    immersive
                                        ? "relative min-h-0 min-w-0 flex-1 overflow-hidden outline-none md:p-3"
                                        : // `relative`: elementos absolutos do conteúdo ficam presos à área que rola, nunca à página.
                                          cn("relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden outline-none py-6", PAGE_GUTTER_X)
                                }
                            >
                                {breadcrumbRoot && !immersive && <ShellBreadcrumb root={breadcrumbRoot} page={page} trail={pageTrail} />}
                                <div className={immersive ? "h-full" : "flex-1"}>
                                    <ShellTrailContext.Provider value={breadcrumbRoot ? setPageTrail : null}>
                                        <SwitchViewContext.Provider value={switchView}>
                                            <RouteGuard area={area}>{children}</RouteGuard>
                                        </SwitchViewContext.Provider>
                                    </ShellTrailContext.Provider>
                                </div>
                                {!immersive && <ShellFooter />}
                            </motion.main>
                        </AnimatePresence>
                    </div>
                </div>
            </div>
            {/* Agente Assistente (ZC-20): em todas as áreas logadas (CRMs, início, perfil e administração). Guias de
                primeiros passos, realce do agente e modo de seleção do editor (ZC-24) no mesmo estado de interface. */}
            <AssistantFab />
            <Suspense fallback={null}>
                <GuideHost />
                <GuideSelectionMode />
            </Suspense>
            <AgentHighlight />
        </NavigationGuardProvider>
        </AssistantUiProvider>
    )
}

/** Rodapé de toda página (#188). */
function ShellFooter() {
    return (
        // O ano do servidor e o do navegador só divergem na virada do ano: sem aviso de hidratação.
        <footer suppressHydrationWarning className="mt-10 pt-4 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Zaturno · {new Date().getFullYear()}
        </footer>
    )
}
