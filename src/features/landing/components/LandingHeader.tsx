"use client"

import { useState } from "react"
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion"
import { Menu, X } from "lucide-react"
import { buttonVariants } from "@/components/zaturno/button"
import { ZaturnoLogoLink } from "@/components/brand/ZaturnoLogoLink"
import { cn } from "@/lib/utils"
import type { LandingNavItem } from "../utils/landing-sections"
import type { LandingCtas } from "../utils/landing-cta"
import type { LandingAgentsNav } from "../utils/agent-nav"
import type { AgentsHighlightConfig } from "../agents-highlight-schema"
import { useAgentsHighlight } from "../hooks/useAgentsHighlight"
import { AgentsHighlightDot } from "./AgentsHighlight"
import { LandingAgentsMenu, LandingAgentsMobileList } from "./LandingAgentsMenu"
import { LandingCtaButtons } from "./LandingCtaButtons"
import { LANDING_CONTAINER } from "./landing-layout"

/**
 * Topo fixo: transparente sobre o início e com fundo ao rolar. Âncoras das seções visíveis (na ordem publicada), o
 * menu "Agentes" (ZC-58, páginas dos agentes) e os botões da sessão; no celular, um menu que fecha ao escolher um destino.
 */
/** Altura máxima do menu do celular: a janela menos a barra do topo (`h-800`) e a área segura de cima. */
export const MOBILE_MENU_MAX_HEIGHT = "calc(100dvh - var(--spacing-800) - env(safe-area-inset-top, 0px))"

export function LandingHeader({ ctas, nav, agents, highlight: highlightConfig }: { ctas: LandingCtas; nav: LandingNavItem[]; agents: LandingAgentsNav; highlight: AgentsHighlightConfig }) {
    const { scrollY } = useScroll()
    const [scrolled, setScrolled] = useState(false)
    const [open, setOpen] = useState(false)
    // Destaque do botão "Agentes" (ZC-61): o mesmo estado no topo do computador e no botão do menu do celular.
    const highlight = useAgentsHighlight(highlightConfig)
    const mobileDot = highlightConfig.ativo && highlightConfig.celular
    useMotionValueEvent(scrollY, "change", (value) => setScrolled(value > 8))
    const close = () => setOpen(false)

    return (
        <header
            className={cn(
                // App instalado (ZC-49): o fundo do topo cobre o notch e o conteúdo fica abaixo dele.
                "fixed inset-x-0 top-0 z-sticky border-b transition-colors duration-200 safe-area-t safe-area-x",
                scrolled || open ? "border-default bg-surface/90 backdrop-blur-md" : "border-transparent bg-transparent",
            )}
            data-testid="landing-header"
        >
            <div className={cn(LANDING_CONTAINER, "flex h-800 items-center justify-between gap-300")}>
                <ZaturnoLogoLink variant="crm" tone="negative" height={28} priority onClick={close} />
                <nav aria-label="Seções" className="hidden items-center gap-400 md:flex">
                    {nav.map((item) => (
                        <a key={item.id} href={item.href} className="text-body font-medium text-subtle transition-colors hover:text-default">
                            {item.label}
                        </a>
                    ))}
                    <LandingAgentsMenu nav={agents} highlight={highlight} />
                </nav>
                <LandingCtaButtons ctas={ctas} size="md" className="hidden md:flex" />
                {/* Botão do DS sem a dica (Tooltip): o nome já está no rótulo e a dica divergia na hidratação desta página. */}
                <button
                    type="button"
                    className={cn(buttonVariants({ appearance: "subtle", size: "md", iconOnly: true }), "md:hidden", mobileDot && "relative")}
                    aria-label={open ? "Fechar menu" : "Abrir menu"}
                    aria-expanded={open}
                    aria-controls="landing-mobile-menu"
                    onClick={() => {
                        if (!open && mobileDot) highlight.onOpened()
                        setOpen(!open)
                    }}
                >
                    {open ? <X aria-hidden className="size-icon-sm" /> : <Menu aria-hidden className="size-icon-sm" />}
                    <AgentsHighlightDot state={highlight} open={open} />
                </button>
            </div>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        id="landing-mobile-menu"
                        key="menu"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="overflow-hidden md:hidden"
                    >
                        {/* Cabe na altura útil da janela (abaixo da barra do topo) e rola: em tela baixa os botões continuam alcançáveis. */}
                        <div className={cn(LANDING_CONTAINER, "flex flex-col gap-300 overflow-y-auto overscroll-contain pb-300")} style={{ maxHeight: MOBILE_MENU_MAX_HEIGHT }} data-testid="landing-mobile-menu-body">
                            <nav aria-label="Seções" className="flex flex-col gap-100">
                                {nav.map((item) => (
                                    <a key={item.id} href={item.href} onClick={close} className="rounded-100 px-100 py-100 text-body-large font-medium text-default hover:bg-neutral">
                                        {item.label}
                                    </a>
                                ))}
                            </nav>
                            <LandingAgentsMobileList nav={agents} onNavigate={close} highlight={highlight} />
                            <LandingCtaButtons ctas={ctas} stack onNavigate={close} />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    )
}
