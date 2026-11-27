"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Controller, type UseFormReturn } from "react-hook-form"
import { Switch } from "@/components/ui/switch"
import type { TopicsSettings } from "../../schemas"
import { SwitchRow } from "./SectionShell"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

/**
 * ZC-69: "Ignorar mensagens de robô" (Assuntos e passagem, D3 em 27/11/2026) e, dentro dela, "Confirmar com a IA antes de
 * responder" (D7). Sem verificador disponível na integração, a sub-opção fica desabilitada e valem só os sinais do CRM.
 */
export function RobotSettings({ form, aiAvailable }: { form: UseFormReturn<TopicsSettings>; aiAvailable: boolean }) {
    const ignore = form.watch("robo.ignorar")
    return (
        <div className="space-y-2">
            <SwitchRow
                id="agent-ignore-robot"
                label="Ignorar mensagens de robô"
                description="O agente não responde a menus automáticos, respostas automáticas e chatbots de fluxo fixo. Conversar com outra IA continua permitido."
                control={<Controller control={form.control} name="robo.ignorar" render={({ field }) => <Switch id="agent-ignore-robot" checked={field.value} onCheckedChange={field.onChange} />} />}
            />
            <AnimatePresence initial={false}>
                {ignore && (
                    <motion.div key="robot-ai" {...reveal} className="space-y-1 overflow-hidden">
                        <SwitchRow
                            id="agent-robot-ai"
                            label="Confirmar com a IA antes de responder"
                            description="Antes de responder, a IA confere se a mensagem veio de um robô."
                            control={
                                <Controller
                                    control={form.control}
                                    name="robo.confirmarIa"
                                    render={({ field }) => <Switch id="agent-robot-ai" checked={field.value} disabled={!aiAvailable} onCheckedChange={field.onChange} />}
                                />
                            }
                        />
                        {!aiAvailable && <p className="text-xs text-muted-foreground">A confirmação pela IA não está disponível agora; valem só os sinais do CRM.</p>}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    )
}
