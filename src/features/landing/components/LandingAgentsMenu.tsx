"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import type { LandingAgentsNav } from "../utils/agent-nav"

const itemClass = "rounded-100 px-150 py-100 text-body font-medium transition-colors hover:bg-neutral"

/**
 * Menu "Agentes" do topo no desktop (ZC-58): um botão que abre a lista das páginas dos agentes. Painel dentro do
 * próprio topo (sem portal), para continuar no clima escuro da página; Esc e clique fora fecham.
 */
export function LandingAgentsMenu({ nav }: { nav: LandingAgentsNav }) {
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
    return (
        <div ref={root} className="relative">
            <button
                ref={button}
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((value) => !value)}
                className={cn("inline-flex items-center gap-050 rounded-100 text-body font-medium transition-colors hover:text-default", active ? "text-default" : "text-subtle")}
            >
                {nav.label}
                <motion.span aria-hidden animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} className="inline-flex">
                    <ChevronDown className="size-icon-sm" />
                </motion.span>
            </button>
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

/** As mesmas páginas no menu do celular, como um grupo com título. */
export function LandingAgentsMobileList({ nav, onNavigate }: { nav: LandingAgentsNav; onNavigate: () => void }) {
    return (
        <div className="flex flex-col gap-050">
            <p className="px-100 text-body-small font-medium text-subtlest">{nav.label}</p>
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
