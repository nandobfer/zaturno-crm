"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import type { AgentsHighlightState } from "../hooks/useAgentsHighlight"
import type { LandingAgentsNav } from "../utils/agent-nav"
import { AGENTS_HIGHLIGHT_COLOR_VAR } from "../utils/agents-highlight"
import { AgentsHighlight } from "./AgentsHighlight"

const itemClass = "rounded-100 px-150 py-100 text-body font-medium transition-colors hover:bg-neutral"

/**
 * Menu "Agentes" do topo no desktop (ZC-58): um botão que abre a lista das páginas dos agentes. Painel dentro do
 * próprio topo (sem portal), para continuar no clima escuro da página; Esc e clique fora fecham. O destaque (ZC-61)
 * envolve o botão sem trocá-lo.
 */
export function LandingAgentsMenu({ nav, highlight }: { nav: LandingAgentsNav; highlight: AgentsHighlightState }) {
    const [open, setOpen] = useState(false)
    const root = useRef<HTMLDivElement>(null)
    const button = useRef<HTMLButtonElement>(null)
    const panelId = useId()

    useEffect(() => {
        if (!open) return
        const onPointer = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false)
        }
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return
            setOpen(false)
            button.current?.focus()
        }
        document.addEventListener("pointerdown", onPointer)
        document.addEventListener("keydown", onKey)
        return () => {
            document.removeEventListener("pointerdown", onPointer)
            document.removeEventListener("keydown", onKey)
        }
    }, [open])

    const active = nav.links.some((link) => link.current)
    const toggle = () => {
        if (!open) highlight.onOpened()
        setOpen(!open)
    }
    return (
        <div ref={root} className="relative">
            <AgentsHighlight state={highlight} open={open}>
                <button
                    ref={button}
                    type="button"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={toggle}
                    className={cn("inline-flex items-center gap-050 rounded-100 text-body font-medium transition-colors hover:text-default", active ? "text-default" : "text-subtle")}
                >
                    {nav.label}
                    <motion.span aria-hidden animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} className="inline-flex">
                        <ChevronDown className="size-icon-sm" />
                    </motion.span>
                </button>
            </AgentsHighlight>
            <AnimatePresence>
                {open && (
                    <motion.div
                        id={panelId}
                        key="agents"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="absolute left-0 top-full z-popover mt-150 w-max min-w-full rounded-200 border border-default bg-surface-overlay p-100 shadow-overlay"
                    >
                        <nav aria-label={nav.label} className="flex flex-col gap-050">
                            {nav.links.map((link) => (
                                <Link key={link.id} href={link.href} aria-current={link.current ? "page" : undefined} onClick={() => setOpen(false)} className={cn(itemClass, link.current ? "text-brand" : "text-default")}>
                                    {link.label}
                                </Link>
                            ))}
                        </nav>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}

/**
 * As mesmas páginas no menu do celular, como um grupo com título. Com o destaque ligado no celular (ZC-61), o título
 * ganha um ponto parado na cor do destaque.
 */
export function LandingAgentsMobileList({ nav, onNavigate, highlight }: { nav: LandingAgentsNav; onNavigate: () => void; highlight?: AgentsHighlightState }) {
    const marked = Boolean(highlight?.config.ativo && highlight.config.celular)
    return (
        <div className="flex flex-col gap-050">
            <p className={cn("px-100 text-body-small font-medium text-subtlest", marked && "flex items-center gap-075")}>
                {marked && highlight && <span aria-hidden data-testid="agents-highlight-title-dot" className="size-075 shrink-0 rounded-full" style={{ background: AGENTS_HIGHLIGHT_COLOR_VAR[highlight.config.cor] }} />}
                {nav.label}
            </p>
            <nav aria-label={nav.label} className="flex flex-col gap-050">
                {nav.links.map((link) => (
                    <Link
                        key={link.id}
                        href={link.href}
                        aria-current={link.current ? "page" : undefined}
                        onClick={onNavigate}
                        className={cn("rounded-100 px-100 py-100 text-body-large font-medium hover:bg-neutral", link.current ? "text-brand" : "text-default")}
                    >
                        {link.label}
                    </Link>
                ))}
            </nav>
        </div>
    )
}
