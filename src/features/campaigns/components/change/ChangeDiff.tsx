"use client"

import { motion, useReducedMotion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ChangeLine } from "../../utils/campaign-change"
import { summaryContainer, summaryItem } from "../wizard/summary/SummaryParts"

/** "O que mudou" de uma alteração (#293): uma linha por campo, antes → depois. */
export function ChangeDiff({ lines, className }: { lines: readonly ChangeLine[]; className?: string }) {
    const reduceMotion = useReducedMotion()
    if (!lines.length) return null
    return (
        <motion.dl aria-label="O que mudou" variants={summaryContainer} initial={reduceMotion ? false : "hidden"} animate="visible" className={cn("divide-y rounded-md border bg-card", className)}>
            {lines.map((line) => (
                <motion.div key={line.campo} variants={summaryItem} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-3">
                    <dt className="font-medium">{line.campo}</dt>
                    <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="break-words text-muted-foreground line-through decoration-muted-foreground/50">{line.antes}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="passa a ser" />
                        <span className="break-words font-medium text-foreground">{line.depois}</span>
                    </dd>
                </motion.div>
            ))}
        </motion.dl>
    )
}
