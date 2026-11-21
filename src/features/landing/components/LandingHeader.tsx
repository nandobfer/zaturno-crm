"use client"

import { useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion"
import { Menu, X } from "lucide-react"
import { buttonVariants } from "@/components/zaturno/button"
import { ZaturnoLogo } from "@/components/brand/ZaturnoLogo"
import { cn } from "@/lib/utils"
import { LANDING_NAV } from "../content"
import type { LandingCtas } from "../utils/landing-cta"
import { LandingCtaButtons } from "./LandingCtaButtons"
import { LANDING_CONTAINER } from "./landing-layout"

/**
 * Topo fixo: transparente sobre o início e com fundo ao rolar. Âncoras das seções e os botões da sessão; no celular,
 * um menu que fecha ao escolher um destino.
 */
export function LandingHeader({ ctas, showPlans }: { ctas: LandingCtas; showPlans: boolean }) {
    const { scrollY } = useScroll()
    const [scrolled, setScrolled] = useState(false)
    const [open, setOpen] = useState(false)
    useMotionValueEvent(scrollY, "change", (value) => setScrolled(value > 8))
    const nav = LANDING_NAV.filter((item) => showPlans || item.id !== "planos")
    const close = () => setOpen(false)

    return (
        <header
            className={cn(
                "fixed inset-x-0 top-0 z-sticky border-b transition-colors duration-200",
                scrolled || open ? "border-default bg-surface/90 backdrop-blur-md" : "border-transparent bg-transparent",
            )}
            data-testid="landing-header"
        >
            <div className={cn(LANDING_CONTAINER, "flex h-800 items-center justify-between gap-300")}>
                <Link href="/" aria-label="Zaturno CRM: início da página" className="shrink-0" onClick={close}>
                    <ZaturnoLogo variant="crm" tone="negative" height={28} priority />
                </Link>
                <nav aria-label="Seções" className="hidden items-center gap-400 md:flex">
                    {nav.map((item) => (
                        <a key={item.id} href={`#${item.id}`} className="text-body font-medium text-subtle transition-colors hover:text-default">
                            {item.label}
                        </a>
                    ))}
                </nav>
                <LandingCtaButtons ctas={ctas} size="md" className="hidden md:flex" />
                {/* Botão do DS sem a dica (Tooltip): o nome já está no rótulo e a dica divergia na hidratação desta página. */}
                <button
                    type="button"
                    className={cn(buttonVariants({ appearance: "subtle", size: "md", iconOnly: true }), "md:hidden")}
                    aria-label={open ? "Fechar menu" : "Abrir menu"}
                    aria-expanded={open}
                    aria-controls="landing-mobile-menu"
                    onClick={() => setOpen((value) => !value)}
                >
                    {open ? <X aria-hidden className="size-icon-sm" /> : <Menu aria-hidden className="size-icon-sm" />}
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
                        <div className={cn(LANDING_CONTAINER, "flex flex-col gap-300 pb-300")}>
                            <nav aria-label="Seções" className="flex flex-col gap-100">
                                {nav.map((item) => (
                                    <a key={item.id} href={`#${item.id}`} onClick={close} className="rounded-100 px-100 py-100 text-body-large font-medium text-default hover:bg-neutral">
                                        {item.label}
                                    </a>
                                ))}
                            </nav>
                            <LandingCtaButtons ctas={ctas} stack onNavigate={close} />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    )
}
