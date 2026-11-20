"use client"

import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, Info } from "lucide-react"
import { Controller, type UseFormReturn } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { AGENT_QUOTE_DAYS_MAX, AGENT_QUOTE_DAYS_MIN, HANDOFF_REASON_LABELS, HANDOFF_TRIGGERS, QUOTE_DEPENDENT_TRIGGERS, STOCK_TRIGGERS, TRIGGER_OFF_NOTICES, type TriggerReason } from "../../constants"
import type { TopicsSettings } from "../../schemas"
import { SwitchRow } from "./SectionShell"
import { FieldMessage } from "@/components/crm/field"

const reveal = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 }, transition: { duration: 0.2 } }

function TriggerNotice({ reason }: { reason: TriggerReason }) {
    const warning = reason === "pediu_pessoa"
    const Icon = warning ? AlertTriangle : Info
    return (
        <motion.div {...reveal} className="overflow-hidden">
            <div
                className={cn(
                    "flex items-start gap-2 rounded-md border p-3 text-sm",
                    warning ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200" : "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200",
                )}
                role="status"
            >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>{TRIGGER_OFF_NOTICES[reason]}</p>
            </div>
        </motion.div>
    )
}

/**
 * Gatilhos de passagem da aba Assuntos e passagem. Sem "Pedido de cotação" (o agente envia a
 * cotação), "Pedido de preço" e "Quer comprar" ficam desligados e somem; aparece a validade da
 * cotação enviada pelo agente. "Consulta de estoque" só aparece com a fonte de estoque na empresa (issue #116).
 */
export function TriggerSettings({ form, estoque = false }: { form: UseFormReturn<TopicsSettings>; estoque?: boolean }) {
    const gatilhos = form.watch("gatilhos")
    const agentQuotes = gatilhos.pedido_cotacao === false
    const visible = HANDOFF_TRIGGERS.filter((trigger) => !(agentQuotes && QUOTE_DEPENDENT_TRIGGERS.includes(trigger.reason)) && (estoque || !STOCK_TRIGGERS.includes(trigger.reason)))
    const prazoError = form.formState.errors.cotacaoPrazoDias?.message

    const toggle = (reason: TriggerReason, value: boolean, onChange: (value: boolean) => void) => {
        onChange(value)
        if (reason === "pedido_cotacao" && !value) for (const dependent of QUOTE_DEPENDENT_TRIGGERS) form.setValue(`gatilhos.${dependent}`, false, { shouldDirty: true })
    }

    return (
        <div className="space-y-2">
            <p className="text-sm font-medium">Gatilhos de passagem</p>
            <AnimatePresence initial={false}>
                {visible.map((trigger) => (
                    <motion.div key={trigger.reason} {...reveal} className="space-y-2 overflow-hidden">
                        <SwitchRow
                            id={`agent-trigger-${trigger.reason}`}
                            label={HANDOFF_REASON_LABELS[trigger.reason]}
                            description={trigger.when}
                            control={
                                <Controller
                                    control={form.control}
                                    name={`gatilhos.${trigger.reason}`}
                                    render={({ field }) => <Switch id={`agent-trigger-${trigger.reason}`} checked={field.value} onCheckedChange={(value) => toggle(trigger.reason, value, field.onChange)} />}
                                />
                            }
                        />
                        <AnimatePresence initial={false}>{TRIGGER_OFF_NOTICES[trigger.reason] && gatilhos[trigger.reason] === false && <TriggerNotice key="notice" reason={trigger.reason} />}</AnimatePresence>
                        {trigger.reason === "pedido_cotacao" && (
                            <AnimatePresence initial={false}>
                                {agentQuotes && (
                                    <motion.div key="quote-days" {...reveal} className="space-y-1.5 overflow-hidden">
                                        <Label htmlFor="agent-quote-days">
                                            Validade da cotação enviada pelo agente (dias, {AGENT_QUOTE_DAYS_MIN} a {AGENT_QUOTE_DAYS_MAX})
                                        </Label>
                                        <Input
                                            aria-invalid={Boolean(prazoError)}
                                            id="agent-quote-days"
                                            type="number"
                                            placeholder="Sem prazo"
                                            {...form.register("cotacaoPrazoDias", { setValueAs: (value: unknown) => (value === "" || value === null || value === undefined ? null : Number(value)) })}
                                        />
                                        <p className="text-xs text-muted-foreground">Sem prazo, o PDF não mostra validade. Com oferta, a validade nunca passa do fim dela.</p>
                                        <FieldMessage message={prazoError} />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        )}
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    )
}
