"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Info, Scale } from "lucide-react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { Card } from "@/components/zaturno/card"
import { ToggleCard } from "@/components/crm/toggle-card"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { integrationPath } from "@/lib/integrations/catalog"
import type { GarimpeiroFeatureSettings } from "../../schemas"
import { FallbackListSection } from "../FallbackListSection"
import { ProviderModelFields, type ProviderModelChoiceValue } from "../ProviderModelFields"
import { fallbackListErrors } from "../useFeatureForm"
import { GarimpeiroJevThresholds } from "./GarimpeiroJevThresholds"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * "Pontuação com o JEV" do Agente Garimpeiro (ZC-50): ligado, o CRM pergunta ao JEV, por critério, se a candidata
 * atende e, por motivo de desqualificação, se ela se encaixa (ZC-66). Só respostas além dos limiares configurados
 * valem; no meio, em falha ou com o JEV fora do ar, vale a avaliação do modelo.
 */
export function GarimpeiroJevCard({ form, providers, readOnly }: { form: UseFormReturn<GarimpeiroFeatureSettings>; providers: readonly AiProviderStatusDto[]; readOnly: boolean }) {
    const enabled = useWatch({ control: form.control, name: "jev.enabled" })
    const model = useWatch({ control: form.control, name: "jev.model" })
    const fallbacks = useWatch({ control: form.control, name: "jev.fallbacks" }) ?? []
    const jev = providers.find((provider) => provider.id === "jev")
    const errors = form.formState.errors.jev
    const notice = !jev?.configured ? "O JEV não está configurado: cadastre a API key em Provedores para ligar a pontuação com o JEV." : null
    const setFallbacks = (next: ProviderModelChoiceValue[]) =>
        form.setValue(
            "jev.fallbacks",
            next.map((item) => ({ provider: "jev" as const, model: item.model, variant: null })),
            { shouldDirty: true, shouldValidate: true },
        )

    return (
        <Card icon={<Scale />} title="Pontuação com o JEV" description="Opcional. Ligado, cada critério da empresa alvo ideal e cada motivo de desqualificação são conferidos pelo JEV, um modelo de decisão estruturada.">
            <div className="space-y-4">
                <ToggleCard
                    id="garimpeiro-jev-enabled"
                    label="Pontuar com o JEV"
                    description={'O JEV decide só além dos limiares abaixo. No meio, em falha ou fora do ar, vale o modelo de texto. Num motivo de desqualificação, o "sim" do JEV barra a candidata mesmo que o agente diga que não.'}
                    checked={enabled}
                    onCheckedChange={(value) => form.setValue("jev.enabled", value, { shouldDirty: true, shouldValidate: true })}
                    disabled={readOnly || (!enabled && !jev?.configured)}
                    onLabel="Ligado"
                    offLabel="Desligado"
                />
                <AnimatePresence initial={false}>
                    {notice && (
                        <motion.p key="jev-notice" {...reveal} className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground" role="note">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span>
                                {notice}{" "}
                                <Link href={integrationPath("ai_jev")} className="font-medium text-primary underline-offset-4 hover:underline">
                                    Abrir o JEV
                                </Link>
                            </span>
                        </motion.p>
                    )}
                </AnimatePresence>
                <AnimatePresence initial={false}>
                    {enabled && (
                        <motion.div key="jev-settings" {...reveal} className="space-y-4 overflow-hidden">
                            <ProviderModelFields
                                idPrefix="garimpeiro-jev"
                                onlyJev
                                modelLabel="Modelo do JEV"
                                value={{ provider: "jev", model, variant: null }}
                                onChange={(patch) => {
                                    if (patch.model !== undefined) form.setValue("jev.model", patch.model, { shouldDirty: true, shouldValidate: true })
                                }}
                                providers={providers}
                                errors={{ model: errors?.model?.message }}
                                readOnly={readOnly}
                            />
                            <FallbackListSection idPrefix="garimpeiro-jev-fallback" onlyJev value={fallbacks} onChange={setFallbacks} providers={providers} errors={fallbackListErrors(errors?.fallbacks)} readOnly={readOnly} />
                            <GarimpeiroJevThresholds form={form} readOnly={readOnly} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}
