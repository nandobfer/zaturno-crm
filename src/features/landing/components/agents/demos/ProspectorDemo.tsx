"use client"

import { motion } from "framer-motion"
import { Building2, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProspectorPage } from "../../../agent-schemas"
import { DemoFrame, demoTransition, shown } from "./DemoFrame"
import { useDemoLoop } from "./useDemoLoop"

type Script = ProspectorPage["demonstracao"]["roteiro"]

/** Passos: a busca, cada candidata pontuada, o descarte das reprovadas e o cadastro da aprovada. */
export const prospectorSteps = (script: Script) => script.candidatas.length + 3

/**
 * Demonstração do Agente Garimpeiro (ZC-58): a busca publicada é "digitada", as candidatas recebem nota, as reprovadas
 * esmaecem e a aprovada vira cliente + lead no funil.
 */
export function ProspectorDemo({ caption, script }: { caption: string; script: Script }) {
    const count = script.candidatas.length
    const { ref, step } = useDemoLoop<HTMLElement>(prospectorSteps(script))
    const filtered = step >= count + 2
    const done = step >= count + 3
    return (
        <DemoFrame ref={ref} caption={caption} testId="prospector-demo">
            <div className="flex flex-col gap-200">
                <div className="flex items-center gap-100 rounded-200 border border-default bg-surface px-150 py-100">
                    <Search aria-hidden className="size-icon-sm shrink-0 text-icon-subtle" />
                    <motion.p
                        className="min-w-0 flex-1 truncate text-body text-default"
                        initial={false}
                        animate={{ clipPath: step >= 1 ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)" }}
                        transition={{ duration: 0.9, ease: "linear" }}
                    >
                        {script.busca}
                    </motion.p>
                </div>
                <ul className="grid gap-100 sm:grid-cols-2">
                    {script.candidatas.map((candidate, index) => {
                        const visible = step >= index + 2
                        const rejected = filtered && !candidate.aprovada
                        return (
                            <motion.li
                                key={candidate.id}
                                initial={false}
                                animate={{ ...shown(visible), opacity: visible ? (rejected ? 0.4 : 1) : 0 }}
                                transition={demoTransition}
                                className={cn("flex flex-col gap-100 rounded-200 border bg-surface p-150", filtered && candidate.aprovada ? "border-brand" : "border-default")}
                                data-aprovada={candidate.aprovada || undefined}
                            >
                                <div className="flex items-center justify-between gap-100">
                                    <span className={cn("truncate text-body font-medium text-default", rejected && "line-through")}>{candidate.nome}</span>
                                    <span className="text-body-small font-medium tabular-nums text-default">{candidate.nota}</span>
                                </div>
                                <span className="text-body-small text-subtle">{candidate.local}</span>
                                <div aria-hidden className="h-100 overflow-hidden rounded-circle bg-neutral">
                                    <motion.div
                                        className={cn("h-full rounded-circle", candidate.aprovada ? "bg-brand-bold" : "bg-neutral-bold")}
                                        initial={false}
                                        animate={{ width: `${visible ? candidate.nota : 0}%` }}
                                        transition={{ duration: 0.6, ease: "easeOut" }}
                                    />
                                </div>
                            </motion.li>
                        )
                    })}
                </ul>
                <motion.div
                    initial={false}
                    animate={{ ...shown(done), scale: done ? 1 : 0.96 }}
                    transition={demoTransition}
                    className="flex items-start gap-150 rounded-200 border border-brand bg-brand-subtlest p-150"
                    data-testid="prospector-result"
                >
                    <Building2 aria-hidden className="size-icon-md shrink-0 text-icon-brand" />
                    <div className="flex flex-col gap-050">
                        <p className="text-body font-medium text-default">{script.resultado.titulo}</p>
                        <p className="text-body-small text-subtle">{script.resultado.texto}</p>
                    </div>
                </motion.div>
            </div>
        </DemoFrame>
    )
}
