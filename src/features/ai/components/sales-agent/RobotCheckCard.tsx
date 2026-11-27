"use client"

import { AnimatePresence, motion } from "framer-motion"
import { BotOff, Info } from "lucide-react"
import { useWatch, type UseFormReturn } from "react-hook-form"
import { Card } from "@/components/zaturno/card"
import { TextArea } from "@/components/zaturno/textarea"
import { OptionTabs } from "@/components/crm/option-tabs"
import type { AiProviderStatusDto } from "@/lib/ai/providers"
import { ROBOT_CHECK_SOURCE_LABELS, ROBOT_CHECK_SOURCES, ROBOT_INSTRUCTIONS_MAX, type RobotCheckSource } from "../../constants"
import type { SalesAgentFeatureSettings } from "../../schemas"
import { ProviderModelFields, type ProviderModelChoiceValue } from "../ProviderModelFields"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

interface RobotCheckCardProps {
    form: UseFormReturn<SalesAgentFeatureSettings>
    providers: readonly AiProviderStatusDto[]
    readOnly: boolean
}

/**
 * "Mensagens de robô" (ZC-69): quem responde "é robô?" antes de o agente atender e a instrução da pergunta. D3/D6 (dono em
 * 27/11/2026): JEV (padrão, com o modelo do card "Decisões com o JEV"), o mesmo do agente ou outro provedor de texto.
 * Cada empresa liga ou desliga em Configurações › Agente Atendente › Assuntos e passagem.
 */
export function RobotCheckCard({ form, providers, readOnly }: RobotCheckCardProps) {
    const fonte = useWatch({ control: form.control, name: "robo.fonte" }) ?? "jev"
    const jevEnabled = useWatch({ control: form.control, name: "jev.enabled" })
    const provider = useWatch({ control: form.control, name: "robo.provider" })
    const model = useWatch({ control: form.control, name: "robo.model" })
    const variant = useWatch({ control: form.control, name: "robo.variant" })
    const errors = form.formState.errors.robo
    const set = <K extends "fonte" | "provider" | "model" | "variant">(key: K, value: SalesAgentFeatureSettings["robo"][K]) =>
        form.setValue(`robo.${key}`, value as never, { shouldDirty: true, shouldValidate: true })
    const setChoice = (patch: Partial<ProviderModelChoiceValue>) => {
        if (patch.provider !== undefined) set("provider", patch.provider as SalesAgentFeatureSettings["robo"]["provider"])
        if (patch.model !== undefined) set("model", patch.model)
        if (patch.variant !== undefined) set("variant", patch.variant)
    }

    return (
        <Card
            icon={<BotOff />}
            title="Mensagens de robô"
            description="Antes de abrir o atendimento, o CRM pergunta se a mensagem veio de um robô (menu automático, resposta automática, chatbot de fluxo fixo). Robô não recebe resposta; outra IA conversando, sim. Cada empresa liga a confirmação em Assuntos e passagem."
        >
            <div className="space-y-4">
                <div className="space-y-1.5">
                    <p id="sales-agent-robot-source-label" className="text-sm font-medium">
                        Quem confere
                    </p>
                    <OptionTabs<RobotCheckSource>
                        id="sales-agent-robot-source"
                        aria-labelledby="sales-agent-robot-source-label"
                        value={fonte}
                        onChange={(value) => set("fonte", value)}
                        disabled={readOnly}
                        options={ROBOT_CHECK_SOURCES.map((value) => ({ value, label: ROBOT_CHECK_SOURCE_LABELS[value] }))}
                    />
                </div>
                <AnimatePresence initial={false}>
                    {fonte === "jev" && !jevEnabled && (
                        <motion.p key="robot-jev-off" {...reveal} className="flex items-start gap-2 overflow-hidden text-xs text-muted-foreground" role="note">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span>Usa o modelo das Decisões com o JEV. Com elas desligadas, valem só os sinais do CRM (botão ou lista, mensagem repetida e menu automático).</span>
                        </motion.p>
                    )}
                    {fonte === "provedor" && (
                        <motion.div key="robot-provider" {...reveal} className="overflow-hidden">
                            <ProviderModelFields
                                idPrefix="sales-agent-robot"
                                value={{ provider: provider ?? null, model: model ?? null, variant: variant ?? null }}
                                onChange={setChoice}
                                providers={providers}
                                errors={{ provider: errors?.provider?.message, model: errors?.model?.message }}
                                readOnly={readOnly}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
                <TextArea
                    id="sales-agent-robot-instructions"
                    label="Instrução da pergunta “é robô?”"
                    rows={4}
                    maxLength={ROBOT_INSTRUCTIONS_MAX}
                    error={errors?.instructions?.message}
                    helperText="O CRM acrescenta os exemplos de robô e de conversa e o formato da resposta."
                    disabled={readOnly}
                    {...form.register("robo.instructions")}
                />
            </div>
        </Card>
    )
}
