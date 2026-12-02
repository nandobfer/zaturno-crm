"use client"

import { motion, useReducedMotion } from "framer-motion"
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { EMBEDDED_SIGNUP_STEP_LABELS, EMBEDDED_SIGNUP_STEPS, type EmbeddedSignupStep } from "@/features/whatsapp/embedded-signup/types"

type StepMark = "pendente" | "andamento" | "ok" | "falhou"

/** Marca de cada etapa: em andamento (todas giram), concluídas, ou até a que falhou. */
export function stepMarks(mode: "andamento" | "ok" | { falhou: EmbeddedSignupStep | null }): Record<EmbeddedSignupStep, StepMark> {
    const failedAt = typeof mode === "object" ? (mode.falhou ? EMBEDDED_SIGNUP_STEPS.indexOf(mode.falhou) : -1) : -1
    return Object.fromEntries(
        EMBEDDED_SIGNUP_STEPS.map((step, index) => {
            if (mode === "andamento") return [step, "andamento"]
            if (mode === "ok") return [step, "ok"]
            if (failedAt < 0) return [step, "pendente"]
            return [step, index < failedAt ? "ok" : index === failedAt ? "falhou" : "pendente"]
        }),
    ) as Record<EmbeddedSignupStep, StepMark>
}

const ICON: Record<StepMark, typeof Circle> = { pendente: Circle, andamento: Loader2, ok: CheckCircle2, falhou: XCircle }

/** Etapas da conexão (Cadastro incorporado, ZC-81), entrando em sequência com Framer Motion. */
export function EmbeddedSignupSteps({ marks, skipRegistration = false }: { marks: Record<EmbeddedSignupStep, StepMark>; skipRegistration?: boolean }) {
    const reduce = useReducedMotion()
    const steps = EMBEDDED_SIGNUP_STEPS.filter((step) => !(skipRegistration && step === "registro"))
    return (
        <ol className="space-y-1.5" aria-label="Etapas da conexão">
            {steps.map((step, index) => {
                const mark = marks[step]
                const Icon = ICON[mark]
                return (
                    <motion.li
                        key={step}
                        initial={reduce ? false : { opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.18, delay: reduce ? 0 : index * 0.04 }}
                        data-mark={mark}
                        className={cn("flex items-center gap-2 text-sm", mark === "pendente" && "text-muted-foreground", mark === "falhou" && "font-medium text-destructive")}
                    >
                        <Icon className={cn("h-4 w-4 shrink-0", mark === "andamento" && "animate-spin text-primary", mark === "ok" && "text-emerald-600")} aria-hidden />
                        {EMBEDDED_SIGNUP_STEP_LABELS[step]}
                    </motion.li>
                )
            })}
        </ol>
    )
}
