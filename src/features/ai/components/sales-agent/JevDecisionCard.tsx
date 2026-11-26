"use client"

import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { Info, Scale } from "lucide-react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { Card } from "@/components/zaturno/card"
import { ToggleCard } from "@/components/crm/toggle-card"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { integrationPath } from "@/lib/integrations/catalog"
import { JEV_FIXED_DECISIONS } from "../../constants"
import type { SalesAgentFeatureSettings } from "../../schemas"
import { JEV_THRESHOLDS } from "@/features/sales-agent/utils/jev-turn"
import { FallbackListSection } from "../FallbackListSection"
import { ProviderModelFields, type ProviderModelChoiceValue } from "../ProviderModelFields"
import { fallbackListErrors } from "../useFeatureForm"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

interface JevDecisionCardProps {
    form: UseFormReturn<SalesAgentFeatureSettings>
    providers: readonly AiProviderStatusDto[]
    readOnly: boolean
}

function jevNotice(jev: AiProviderStatusDto | undefined): string | null {
    if (!jev?.configured) return "O JEV não está configurado: cadastre a API key em Provedores para ligar as decisões."
    if (!jev.connected) return "O JEV ainda não passou no teste de conexão. Sem resposta do JEV, o agente decide sozinho."
    return null
}

const pct = (value: number) => `${Math.round(value * 100)}%`
const { sim: YES, nao: NO } = JEV_THRESHOLDS.passagem

/**
 * "Decisões com o JEV" do Agente Vendedor: com o JEV ligado, o CRM consulta o JEV nos pontos fixos
 * do turno (uma pergunta sim/não por condição). Só respostas seguras decidem; no meio, vale o modelo.
 */
export function JevDecisionCard({ form, providers, readOnly }: JevDecisionCardProps) {
    const enabled = useWatch({ control: form.control, name: "jev.enabled" })
    const model = useWatch({ control: form.control, name: "jev.model" })
    const fallbacks = useWatch({ control: form.control, name: "jev.fallbacks" }) ?? []
    const jev = providers.find((provider) => provider.id === "jev")
    const notice = jevNotice(jev)
    const errors = form.formState.errors.jev
    const modelError = errors?.model?.message
    const setFallbacks = (next: ProviderModelChoiceValue[]) =>
        form.setValue(
            "jev.fallbacks",
            next.map((item) => ({ provider: "jev" as const, model: item.model, variant: null })),
            { shouldDirty: true, shouldValidate: true },
        )

    return (
        <Card
            icon={<Scale />}
            title="Decisões com o JEV"
            description="O JEV é um modelo de decisão estruturada. Ligado, o CRM pergunta ao JEV, a cada mensagem do cliente, se cada condição abaixo vale. Sem resposta do JEV, vale o modelo de texto."
        >
            <div className="space-y-4">
                <ToggleCard
                    id="sales-agent-jev-enabled"
                    label="Decidir com o JEV"
                    description={`O JEV decide só quando está seguro (${pct(YES)} ou mais de "sim", ou ${pct(NO)} ou menos). No meio, vale o modelo de texto.`}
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
                                idPrefix="sales-agent-jev"
                                onlyJev
                                modelLabel="Modelo do JEV"
                                value={{ provider: "jev", model, variant: null }}
                                onChange={(patch) => {
                                    if (patch.model !== undefined) form.setValue("jev.model", patch.model, { shouldDirty: true, shouldValidate: true })
                                }}
                                providers={providers}
                                errors={{ model: modelError }}
                                readOnly={readOnly}
                            />
                            <FallbackListSection
                                idPrefix="sales-agent-jev-fallback"
                                onlyJev
                                value={fallbacks}
                                onChange={setFallbacks}
                                providers={providers}
                                errors={fallbackListErrors(errors?.fallbacks)}
                                readOnly={readOnly}
                            />
                            <div className="space-y-1.5">
                                <p className="text-sm font-medium">O que o JEV decide (a cada mensagem do cliente)</p>
                                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                                    {JEV_FIXED_DECISIONS.map((item) => (
                                        <li key={item}>{item}</li>
                                    ))}
                                </ul>
                                <p className="text-xs text-muted-foreground">Produto não encontrado continua com o modelo, que vê as buscas no catálogo. As regras do CRM (gatilhos de passagem ligados na empresa, filtro de preço, limites e volume) prevalecem sobre o JEV.</p>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </Card>
    )
}
