"use client"

import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { ArrowLeft, ArrowRight, Check, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { GuideAction, GuideStep } from "../../schemas"
import { withAgentName } from "../../utils/guide-steps"

interface GuideStepBodyProps {
    step: GuideStep
    index: number
    agentName: string
    progress: { position: number; total: number }
    canBack: boolean
    isLast: boolean
    onBack: () => void
    onNext: () => void
    onFinish: () => void
    onAction: (action: GuideAction) => void
}

/** Passo do guia (ZC-24): título, texto em primeira pessoa, botões de ação, progresso, Voltar e Avançar/Concluir. */
export function GuideStepBody({ step, index, agentName, progress, canBack, isLast, onBack, onNext, onFinish, onAction }: GuideStepBodyProps) {
    const reduceMotion = useReducedMotion() ?? false
    return (
        <div className="flex flex-col gap-3 px-4 py-3">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={`${index}-${step.id}`}
                    initial={{ opacity: 0, x: reduceMotion ? 0 : 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: reduceMotion ? 0 : -12 }}
                    transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
                    className="space-y-1.5"
                    aria-live="polite"
                >
                    <h3 className="text-sm font-semibold" data-testid="guide-step-title">
                        {withAgentName(step.titulo, agentName)}
                    </h3>
                    <p className="text-sm text-muted-foreground" data-testid="guide-step-text">
                        {withAgentName(step.texto, agentName)}
                    </p>
                    {step.acoes.length > 0 && (
                        <div className="flex flex-col gap-1.5 pt-1">
                            {step.acoes.map((action) => (
                                <Button key={`${action.destino}${action.complemento}${action.rotulo}`} type="button" size="sm" variant="outline" className="justify-between" onClick={() => onAction(action)}>
                                    {action.rotulo}
                                    <ChevronRight className="h-4 w-4" aria-hidden />
                                </Button>
                            ))}
                        </div>
                    )}
                </motion.div>
            </AnimatePresence>
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground" data-testid="guide-progress">
                    {progress.position} de {progress.total}
                </span>
                <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="ghost" onClick={onBack} disabled={!canBack}>
                        <ArrowLeft className="h-4 w-4" aria-hidden />
                        Voltar
                    </Button>
                    {isLast ? (
                        <Button type="button" size="sm" onClick={onFinish}>
                            <Check className="h-4 w-4" aria-hidden />
                            Concluir
                        </Button>
                    ) : (
                        <Button type="button" size="sm" onClick={onNext}>
                            Avançar
                            <ArrowRight className="h-4 w-4" aria-hidden />
                        </Button>
                    )}
                </div>
            </div>
        </div>
    )
}
