"use client"

import { useFormContext, useWatch } from "react-hook-form"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { AlertTriangle, ArrowRight, CheckCircle2, Info } from "lucide-react"
import type { CampaignData, CampaignInput } from "../../schemas"
import type { WizardStepId } from "../../hooks/useCampaignWizard"
import type { RecipientData } from "../../utils/template-variables"
import { CampaignSummary } from "./CampaignSummary"

/** Pendência que impede a submissão e a etapa onde se resolve. */
export interface SubmitBlocker {
    message: string
    step: WizardStepId | null
    /** Campo a destacar na etapa (opcional). */
    field?: string
}

interface ConfirmStepProps {
    audience: { clientes: number; contatos: number }
    blockers: SubmitBlocker[]
    /** Avisos que não impedem submeter (confirmados antes de enviar para aprovação). */
    warnings?: SubmitBlocker[]
    /** Leva à etapa, com o campo destacado (pendências e "Editar"); ausente em somente leitura. */
    onGoTo?: (step: WizardStepId, field?: string) => void
    sample?: RecipientData | null
}

/** Etapa 5: pendências (cada uma leva à sua etapa) ou "Tudo pronto" e o resumo para conferência. */
export function ConfirmStep({ audience, blockers, warnings = [], onGoTo, sample }: ConfirmStepProps) {
    const { control } = useFormContext<CampaignInput, unknown, CampaignData>()
    const values = useWatch({ control }) as CampaignInput
    const reduceMotion = useReducedMotion()
    const fade = { initial: reduceMotion ? false : { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: reduceMotion ? undefined : { opacity: 0, height: 0 }, transition: { duration: 0.2 } } as const

    return (
        <div className="space-y-6">
            <AnimatePresence initial={false} mode="wait">
                {blockers.length > 0 ? (
                    <motion.div key="blockers" {...fade} role="alert" className="overflow-hidden rounded-lg border border-[color-mix(in_oklab,var(--sp-text-warning)_35%,transparent)] bg-warning p-4 text-warning">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <AlertTriangle className="h-4 w-4" aria-hidden /> Antes de submeter
                        </p>
                        <ul className="mt-2 space-y-1">
                            {blockers.map((blocker) => (
                                <li key={blocker.message}>
                                    {blocker.step && onGoTo ? (
                                        <button type="button" onClick={() => onGoTo(blocker.step!, blocker.field)} className="group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-warning">
                                            {blocker.message}
                                            <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
                                        </button>
                                    ) : (
                                        <span className="block px-2 py-1.5 text-sm">{blocker.message}</span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </motion.div>
                ) : (
                    <motion.p key="ready" {...fade} role="status" className="flex items-center gap-2 overflow-hidden rounded-lg border border-[color-mix(in_oklab,var(--sp-text-success)_35%,transparent)] bg-success px-4 py-3 text-sm font-medium text-success">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> Tudo pronto para submeter.
                    </motion.p>
                )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
                {warnings.length > 0 && (
                    <motion.div key="warnings" {...fade} role="status" className="overflow-hidden rounded-lg border border-[color-mix(in_oklab,var(--sp-text-information)_35%,transparent)] bg-information p-4 text-information">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                            <Info className="h-4 w-4" aria-hidden /> Atenção
                        </p>
                        <ul className="mt-2 space-y-1">
                            {warnings.map((warning) => (
                                <li key={warning.message}>
                                    {warning.step && onGoTo ? (
                                        <button type="button" onClick={() => onGoTo(warning.step!)} className="group flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-information">
                                            {warning.message}
                                            <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
                                        </button>
                                    ) : (
                                        <span className="block px-2 py-1.5 text-sm">{warning.message}</span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </motion.div>
                )}
            </AnimatePresence>
            <CampaignSummary values={values} audience={audience} onEdit={onGoTo} sample={sample} />
        </div>
    )
}
