"use client"

import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import type { AttendantPage } from "../../../agent-schemas"
import { DemoFrame, demoTransition, shown } from "./DemoFrame"
import { useDemoLoop } from "./useDemoLoop"

type Script = AttendantPage["demonstracao"]["roteiro"]

/** Indicador "digitando" do agente: só pontos animados, sem texto. */
function TypingDots() {
    return (
        <span aria-hidden className="inline-flex items-center gap-050 rounded-300 bg-brand-bold px-150 py-150" data-testid="attendant-typing">
            {[0, 1, 2].map((dot) => (
                <motion.span key={dot} className="size-100 rounded-circle bg-inverse" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 0.9, repeat: Infinity, delay: dot * 0.15 }} />
            ))}
        </span>
    )
}

/**
 * Demonstração do Agente Atendente (ZC-58): a conversa publicada no WhatsApp, mensagem a mensagem, com o agente
 * "digitando" antes de responder e o aviso de passagem ao vendedor no fim.
 */
export function AttendantDemo({ caption, script }: { caption: string; script: Script }) {
    const { ref, step, playing } = useDemoLoop<HTMLElement>(script.mensagens.length)
    const initial = script.contato.trim().charAt(0).toUpperCase()
    return (
        <DemoFrame ref={ref} caption={caption} testId="attendant-demo" className="p-0 sm:p-0">
            <div className="flex items-center gap-150 border-b border-default bg-surface px-200 py-150">
                <span aria-hidden className="inline-flex size-500 items-center justify-center rounded-circle bg-brand-subtlest text-body font-medium text-brand">
                    {initial}
                </span>
                <p className="text-body font-medium text-default">{script.contato}</p>
            </div>
            <ol className="flex flex-col gap-150 p-200 sm:p-300">
                {script.mensagens.map((message, index) => {
                    const visible = index < step
                    const typing = playing && index === step && message.autor === "agente"
                    if (message.autor === "aviso") {
                        return (
                            <motion.li key={message.id} initial={false} animate={shown(visible)} transition={demoTransition} className="flex justify-center">
                                <span className="rounded-circle border border-brand bg-brand-subtlest px-200 py-075 text-center text-body-small font-medium text-brand">{message.texto}</span>
                            </motion.li>
                        )
                    }
                    const agent = message.autor === "agente"
                    return (
                        <li key={message.id} className={cn("relative flex", agent ? "justify-end" : "justify-start")}>
                            <motion.p
                                initial={false}
                                animate={shown(visible)}
                                transition={demoTransition}
                                className={cn(
                                    "max-w-sm rounded-300 px-200 py-100 text-body text-pretty",
                                    agent ? "rounded-br-100 bg-brand-bold text-inverse" : "rounded-bl-100 bg-neutral text-default",
                                )}
                            >
                                {message.texto}
                            </motion.p>
                            {typing && (
                                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute right-0 top-0">
                                    <TypingDots />
                                </motion.span>
                            )}
                        </li>
                    )
                })}
            </ol>
        </DemoFrame>
    )
}
