"use client"

import { useEffect, useMemo } from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Controller, type UseFormReturn } from "react-hook-form"
import { Button } from "@/components/zaturno/button"
import { Label } from "@/components/zaturno/field"
import { Lozenge } from "@/components/zaturno/lozenge"
import { BoxInput } from "@/components/crm/box-input"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FieldMessage } from "@/components/crm/field"
import { cn } from "@/lib/utils"
import { SectionShell } from "@/features/sales-agent/components/settings/SectionShell"
import { AI_SUGGESTED_LABEL_SAVE, ANALYSIS_WINDOWS, CLASSIFICADOR_SIGNALS, SIGNAL_HINTS, SIGNAL_LABELS, VARIETY_BASE_HINT, VARIETY_BASE_LABELS, VARIETY_BASES, type VarietyBase } from "../../constants"
import { useSuggestWeights } from "../../hooks/useClassificador"
import { signalsSectionSchema, weightsSum, type SignalsSection as SignalsValues } from "../../schemas"
import type { ClassificadorSettingsDto } from "../../types"
import { ClassificationPreview } from "./ClassificationPreview"
import { useClassificadorSection } from "./useClassificadorSection"

const WINDOW_OPTIONS = ANALYSIS_WINDOWS.map((value) => ({ value: String(value) as `${typeof value}`, label: `${value} meses` }))
const VARIETY_OPTIONS = VARIETY_BASES.map((value) => ({ value, label: VARIETY_BASE_LABELS[value] }))

/** Aba Sinais e pesos: janela de análise, pesos (somam 100%) e a sugestão da IA (revisar antes de salvar). */
export function SignalsSection({ settings, onDirtyChange }: { settings: ClassificadorSettingsDto; onDirtyChange: (dirty: boolean) => void }) {
    const { janelaMeses, pesos: savedWeights, variedadeBase } = settings.config
    const saved = useMemo<SignalsValues>(() => ({ janelaMeses, pesos: { ...savedWeights }, variedadeBase }), [janelaMeses, savedWeights, variedadeBase])
    const suggest = useSuggestWeights()
    const { form, dirty, draft, submit, pending, undo } = useClassificadorSection<SignalsValues>({
        resolver: zodResolver(signalsSectionSchema),
        saved,
        settings,
        onDirtyChange,
        toPatch: (values) => ({ sinais: values }),
        toDraft: (values, config) => ({ ...config, janelaMeses: values.janelaMeses, pesos: values.pesos, variedadeBase: values.variedadeBase }),
    })
    const suggestion = settings.sugestaoIa
    // A proposta da IA chega preenchida (com o selo) até alguém salvar.
    const suggestionKey = suggestion ? JSON.stringify(suggestion.pesos) : null
    useEffect(() => {
        if (suggestionKey) form.setValue("pesos", JSON.parse(suggestionKey) as SignalsValues["pesos"], { shouldDirty: true, shouldValidate: true })
    }, [suggestionKey, form])
    const pesos = form.watch("pesos")
    const sum = weightsSum(pesos)
    const sumError = form.formState.errors.pesos?.message ?? form.formState.errors.pesos?.root?.message

    return (
        <SectionShell
            title="Sinais e pesos"
            description="Cada empresa decide o que faz um cliente ser bom. Cada sinal vira uma nota de 0 a 100 pela posição do cliente na base; a nota do cliente é a média ponderada pelos pesos."
            dirty={dirty}
            pending={pending}
            onUndo={undo}
            onSave={() => void submit()}
            action={
                <>
                    <AnimatePresence initial={false}>{suggestion && <motion.span key="ai" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.15 }}><Lozenge appearance="discovery" icon="sparkles">{AI_SUGGESTED_LABEL_SAVE}</Lozenge></motion.span>}</AnimatePresence>
                    <Button size="sm" iconBefore="sparkles" isLoading={suggest.isPending} disabled={!suggest.isPending && !settings.ia.pesos.available} title={settings.ia.pesos.available ? undefined : (settings.ia.pesos.reason ?? undefined)} onClick={() => suggest.mutate()}>
                        Sugerir pesos e cortes
                    </Button>
                </>
            }
        >
            <AnimatePresence initial={false}>
                {suggestion && (
                    <motion.p key="why" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-md bg-discovery p-3 text-sm">
                        {suggestion.justificativa}
                    </motion.p>
                )}
            </AnimatePresence>
            <div className="space-y-1.5">
                <Label>Janela de análise</Label>
                <Controller control={form.control} name="janelaMeses" render={({ field }) => <OptionTabs value={String(field.value) as `${(typeof ANALYSIS_WINDOWS)[number]}`} onChange={(next) => field.onChange(Number(next))} options={WINDOW_OPTIONS} aria-label="Janela de análise" />} />
            </div>
            <ul className="space-y-2" aria-label="Pesos dos sinais">
                {CLASSIFICADOR_SIGNALS.map((signal) => {
                    return (
                        <li key={signal} className="grid items-center gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                            <div className="min-w-0 space-y-0.5">
                                <label htmlFor={`peso-${signal}`} className="text-sm font-medium">
                                    {SIGNAL_LABELS[signal]}
                                </label>
                                <span className="block text-xs text-muted-foreground">{SIGNAL_HINTS[signal]}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <BoxInput id={`peso-${signal}`} type="number" min={0} max={100} inputClassName="text-right" {...form.register(`pesos.${signal}`, { valueAsNumber: true })} />
                                <span className="text-sm text-muted-foreground">%</span>
                            </div>
                            {signal === "variedade" && <VarietyExtras form={form} />}
                        </li>
                    )
                })}
            </ul>
            <p className={cn("text-sm font-medium tabular-nums", sum === 100 ? "text-success" : "text-danger")} aria-live="polite">
                Total: {sum}%
            </p>
            <FieldMessage message={sumError} />
            <ClassificationPreview draft={draft} />
        </SectionShell>
    )
}

/** Abaixo do peso de Variedade: o que ela conta (famílias ou produtos). */
function VarietyExtras({ form }: { form: UseFormReturn<SignalsValues> }) {
    return (
        <div className="space-y-2 sm:col-span-2">
            <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground" id="variedade-base">
                    Variedade conta
                </span>
                <Controller
                    control={form.control}
                    name="variedadeBase"
                    render={({ field }) => <OptionTabs value={field.value ?? "familias"} onChange={(next: VarietyBase) => field.onChange(next)} options={VARIETY_OPTIONS} aria-labelledby="variedade-base" />}
                />
                <p className="text-xs text-muted-foreground">{VARIETY_BASE_HINT}</p>
            </div>
        </div>
    )
}
