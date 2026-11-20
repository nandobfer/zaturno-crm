"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { FilePen } from "lucide-react"
import { cn } from "@/lib/utils"
import { PENDING_CHANGE_LABEL } from "../../constants"

/** Selo "Alteração aguardando aprovação" ao lado do status (#293), com entrada e saída animadas. */
export function PendingChangeBadge({ show, className }: { show: boolean; className?: string }) {
    const reduceMotion = useReducedMotion()
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.span
                    key="pending-change"
                    data-testid="pending-change-badge"
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={reduceMotion ? undefined : { opacity: 0, scale: 0.9 }}
                    transition={{ duration: 0.15 }}
                    className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[color-mix(in_oklab,var(--sp-background-brand-bold)_25%,transparent)] bg-brand-subtlest px-2 py-0.5 text-[11px] font-medium leading-none text-brand",
                        className,
                    )}
                >
                    <FilePen className="h-3 w-3" aria-hidden />
                    {PENDING_CHANGE_LABEL}
                </motion.span>
            )}
        </AnimatePresence>
    )
}
