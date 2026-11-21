"use client"

import type { ReactNode } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { BarChart3, DollarSign, Handshake, Target, UserRound } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Cartões e ícones flutuantes da arte da entrada: usuário, meta, aperto de mãos, dólar e gráfico. Flutuam
 * devagar com Framer Motion; com movimento reduzido, ficam parados.
 */

const card = "absolute flex items-center gap-2.5 rounded-xl border px-3 py-2.5 shadow-xl backdrop-blur-sm"
const cardStyle = {
    background: "color-mix(in oklab, var(--zaturno-painel) 80%, transparent)",
    borderColor: "color-mix(in oklab, var(--zaturno-destaque) 30%, transparent)",
    boxShadow: "0 0 32px color-mix(in oklab, var(--zaturno-destaque) 16%, transparent)",
}
const glyph =
    "flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--zaturno-destaque)_22%,transparent)] text-[var(--zaturno-destaque)] [filter:drop-shadow(0_0_6px_color-mix(in_oklab,var(--zaturno-destaque)_70%,transparent))]"

function Lines({ wide = "w-16", narrow = "w-10" }: { wide?: string; narrow?: string }) {
    return (
        <span className="space-y-1.5">
            <span className={`block h-1.5 rounded-full bg-[color-mix(in_oklab,white_60%,transparent)] ${wide}`} />
            <span className={`block h-1.5 rounded-full bg-[color-mix(in_oklab,var(--zaturno-destaque)_40%,transparent)] ${narrow}`} />
        </span>
    )
}

function Float({ className, delay, children, testId }: { className: string; delay: number; children: ReactNode; testId: string }) {
    const reduce = useReducedMotion()
    return (
        <motion.div
            className={className}
            style={cardStyle}
            data-testid={testId}
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={reduce ? undefined : { duration: 6, delay, repeat: Infinity, ease: "easeInOut" }}
        >
            {children}
        </motion.div>
    )
}

export function HeroFloatingCards() {
    return (
        <>
            <Float className={`${card} left-[66%] top-[11%]`} delay={0} testId="auth-hero-handshake">
                <span className={glyph}>
                    <Handshake className="size-5" />
                </span>
                <Lines />
            </Float>
            <Float className={`${card} left-[4%] top-[20%]`} delay={1.2} testId="auth-hero-user">
                <span className={glyph}>
                    <UserRound className="size-5" />
                </span>
                <Lines wide="w-14" narrow="w-8" />
            </Float>
            <Float className={`${card} right-[-2%] top-[44%] flex-col items-stretch`} delay={0.6} testId="auth-hero-goal">
                <span className="flex items-center gap-2 text-[var(--zaturno-destaque)]">
                    <Target className="size-4" />
                    <span className="h-1.5 w-12 rounded-full bg-[color-mix(in_oklab,white_60%,transparent)]" />
                </span>
                <span className="block h-2 w-36 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--zaturno-destaque)_15%,transparent)]">
                    <span className="block h-full w-4/5 rounded-full bg-[var(--zaturno-destaque)]" />
                </span>
            </Float>
            <Float className={cn(glyph, "absolute left-[20%] top-[67%] size-12 rounded-full border")} delay={1.8} testId="auth-hero-dollar">
                <DollarSign className="size-6" />
            </Float>
            <Float className={cn(glyph, "absolute left-[66%] top-[71%] size-14 rounded-2xl border")} delay={2.4} testId="auth-hero-chart">
                <BarChart3 className="size-7" />
            </Float>
        </>
    )
}
