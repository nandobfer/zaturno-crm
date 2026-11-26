"use client"

import { motion } from "framer-motion"
import { Star } from "lucide-react"
import { AnimatedNumber } from "@/components/motion/AnimatedNumber"
import { cn } from "@/lib/utils"
import type { ClassifierPage } from "../../../agent-schemas"
import { DemoFrame, demoTransition, shown } from "./DemoFrame"
import { useDemoLoop } from "./useDemoLoop"

type Script = ClassifierPage["demonstracao"]["roteiro"]

/** Ordem da lista: a publicada enquanto os clientes entram; no fim, por nota (maior primeiro). */
export function classifierOrder(clientes: Script["clientes"], ranked: boolean): Script["clientes"] {
    return ranked ? [...clientes].sort((a, b) => b.nota - a.nota) : clientes
}

/**
 * Demonstração do Agente Classificador (ZC-58): os clientes publicados entram um a um, a nota sobe com a barra e, no
 * fim, a lista se reordena por nota com os indicados em destaque.
 */
export function ClassifierDemo({ caption, script }: { caption: string; script: Script }) {
    const total = script.clientes.length
    const { ref, step } = useDemoLoop<HTMLElement>(total + 1)
    const visibleIds = new Set(script.clientes.slice(0, step).map((client) => client.id))
    const ranked = step > total
    return (
        <DemoFrame ref={ref} caption={caption} testId="classifier-demo">
            <ol className="flex flex-col gap-100">
                {classifierOrder(script.clientes, ranked).map((client) => {
                    const visible = visibleIds.has(client.id)
                    const highlight = ranked && client.indicado
                    return (
                        <motion.li
                            key={client.id}
                            layout="position"
                            initial={false}
                            animate={shown(visible)}
                            transition={demoTransition}
                            className={cn("flex flex-col gap-100 rounded-200 border bg-surface p-150 transition-colors sm:flex-row sm:items-center sm:gap-200", highlight ? "border-brand" : "border-default")}
                            data-indicado={client.indicado || undefined}
                        >
                            <div className="flex min-w-0 flex-1 items-center gap-100">
                                {client.indicado && <Star aria-hidden className={cn("size-icon-sm shrink-0 transition-colors", highlight ? "fill-current text-icon-brand" : "text-icon-subtle")} />}
                                <span className="truncate text-body font-medium text-default">{client.nome}</span>
                            </div>
                            <div className="flex items-center gap-150">
                                <span className="rounded-100 bg-brand-subtlest px-100 py-050 text-body-small font-medium text-brand">{client.classe}</span>
                                <span className="text-body-small text-subtle">{client.sinal}</span>
                                <div className="flex w-1000 shrink-0 items-center gap-100">
                                    <div aria-hidden className="h-100 flex-1 overflow-hidden rounded-circle bg-neutral">
                                        <motion.div className="h-full rounded-circle bg-brand-bold" initial={false} animate={{ width: `${visible ? client.nota : 0}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
                                    </div>
                                    <AnimatedNumber value={visible ? client.nota : 0} className="w-400 text-right text-body-small font-medium tabular-nums text-default" />
                                </div>
                            </div>
                        </motion.li>
                    )
                })}
            </ol>
        </DemoFrame>
    )
}
