"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2, Smartphone } from "lucide-react"
import { OptionTabs } from "@/components/crm/option-tabs"
import { Field } from "@/components/crm/field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PHONE_REPLY_LABELS, PHONE_REPLY_MODES, type PhoneReplyMode } from "@/features/whatsapp/evolution/constants"
import { phoneReplySchema, type PhoneReplyInput } from "@/features/whatsapp/evolution/schemas"
import type { WhatsAppWebInstanceDto } from "@/features/whatsapp/evolution/types"
import { useSaveInstancePhoneReply } from "../../../hooks/useWhatsAppWebInstances"

const OPTIONS = PHONE_REPLY_MODES.map((mode) => ({ value: mode, label: PHONE_REPLY_LABELS[mode].label }))

/**
 * R4 (dono, 25/11/2026): "Quando alguém responder pelo celular" — por instância, padrão "Passar ao vendedor". Vale para
 * mensagem enviada direto no celular conectado (fora do CRM) numa conversa em que o Agente Atendente atende.
 */
export function PhoneReplySection({ instance, canEdit }: { instance: WhatsAppWebInstanceDto; canEdit: boolean }) {
    const save = useSaveInstancePhoneReply(instance.id)
    const form = useForm<z.input<typeof phoneReplySchema>, unknown, PhoneReplyInput>({ resolver: zodResolver(phoneReplySchema), defaultValues: instance.respostaCelular, mode: "onChange" })
    const { modo: savedMode, minutos: savedMinutes } = instance.respostaCelular
    useEffect(() => form.reset({ modo: savedMode, minutos: savedMinutes }), [savedMode, savedMinutes, form])
    const modo = form.watch("modo") as PhoneReplyMode
    const submit = form.handleSubmit((data) => save.mutate(data))

    return (
        <section className="space-y-3 border-t pt-4">
            <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <Smartphone className="h-4 w-4 text-primary" aria-hidden /> Quando alguém responder pelo celular
                </h3>
                <p className="text-xs text-muted-foreground">O que o Agente Atendente faz quando uma mensagem sai direto do celular conectado. Com &quot;Parar de responder quando uma pessoa responder&quot; ligado no Agente Atendente, aquela opção decide.</p>
            </div>
            <form onSubmit={(event) => void submit(event)} className="space-y-3" noValidate>
                <OptionTabs<PhoneReplyMode>
                    options={OPTIONS}
                    value={modo}
                    onChange={(value) => form.setValue("modo", value, { shouldDirty: true, shouldValidate: true })}
                    aria-label="Quando alguém responder pelo celular"
                    disabled={!canEdit}
                    className="w-full"
                />
                <AnimatePresence mode="wait" initial={false}>
                    <motion.p key={modo} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }} className="text-xs text-muted-foreground">
                        {PHONE_REPLY_LABELS[modo].description}
                    </motion.p>
                </AnimatePresence>
                <AnimatePresence initial={false}>
                    {modo === "pausar_tempo" && (
                        <motion.div key="minutos" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}>
                            <Field labelClassName="text-xs font-semibold" id={`phone-reply-minutes-${instance.id}`} label="Pausar por (minutos)" error={form.formState.errors.minutos?.message}>
                                <Input id={`phone-reply-minutes-${instance.id}`} type="number" inputMode="numeric" min={1} disabled={!canEdit} {...form.register("minutos")} />
                            </Field>
                        </motion.div>
                    )}
                </AnimatePresence>
                {canEdit ? (
                    <Button type="submit" size="sm" disabled={!form.formState.isDirty || !form.formState.isValid || save.isPending}>
                        {save.isPending && <Loader2 className="animate-spin" aria-hidden />} Salvar regra
                    </Button>
                ) : (
                    <p className="text-xs text-muted-foreground">Você pode ver, mas não alterar esta regra.</p>
                )}
            </form>
        </section>
    )
}
