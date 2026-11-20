"use client"

import { useState } from "react"
import Link from "next/link"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { BellRing, ChevronDown, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { formatPhone } from "@/features/clients/utils/phone"
import { useMyDayPreferences, useSaveMyDayPreferences } from "../hooks/useMyDay"
import { myDayPreferencesSchema, type MyDayPreferencesData, type MyDayPreferencesInput } from "../schemas"
import type { MyDayPreferencesDto } from "../types"
import { weekdaysText } from "../utils/morning-summary-schedule"

/** Situação do resumo para a pessoa, em uma frase. */
export function preferencesStatus(preferences: MyDayPreferencesDto): { text: string; tone: "ok" | "warn" | "off" } {
    if (!preferences.empresa.ativo) return { text: "O resumo matinal está desligado na empresa.", tone: "off" }
    if (!preferences.receberResumo) return { text: "Você desligou o resumo matinal.", tone: "off" }
    if (!preferences.celular) return { text: "Cadastre o seu celular para receber o resumo matinal.", tone: "warn" }
    return { text: `Você recebe o resumo às ${preferences.empresa.horario}, ${weekdaysText(preferences.empresa.dias)}, no WhatsApp ${formatPhone(preferences.celular)}.`, tone: "ok" }
}

/**
 * Preferências do resumo matinal no Meu dia (issue #90): o celular (WhatsApp), só para leitura com o atalho
 * "Alterar no perfil" (#298), e "Receber o resumo matinal". Recolhido mostra a situação; aberto, o formulário
 * (mesmo schema da API). Somente leitura no "visualizar como".
 */
export function MorningSummaryPreferencesCard() {
    const preferences = useMyDayPreferences()
    const save = useSaveMyDayPreferences()
    const [open, setOpen] = useState(false)
    const values = preferences.data ? { receberResumo: preferences.data.receberResumo } : undefined
    const form = useForm<MyDayPreferencesInput, unknown, MyDayPreferencesData>({ resolver: zodResolver(myDayPreferencesSchema), values, mode: "onChange" })
    const readOnly = preferences.data?.somenteLeitura ?? false
    const submit = form.handleSubmit((input) => save.mutate(input, { onSuccess: () => setOpen(false) }))

    if (preferences.isLoading) return <Skeleton className="h-14 w-full" aria-label="Carregando as preferências do resumo matinal" />
    if (!preferences.data) return null
    const status = preferencesStatus(preferences.data)

    return (
        <section className="rounded-md border bg-card" aria-labelledby="resumo-matinal-preferencias-title">
            <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <BellRing className={cn("h-4 w-4 shrink-0", status.tone === "ok" ? "text-primary" : status.tone === "warn" ? "text-amber-600" : "text-muted-foreground")} aria-hidden />
                <span className="min-w-0 flex-1">
                    <span id="resumo-matinal-preferencias-title" className="block text-sm font-semibold">
                        Resumo matinal no WhatsApp
                    </span>
                    <span className="block text-xs text-muted-foreground">{status.text}</span>
                </span>
                <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
                </motion.span>
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.form
                        key="form"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                        onSubmit={(event) => void submit(event)}
                        noValidate
                    >
                        <div className="space-y-3 border-t px-4 py-3">
                            {readOnly && <p className="text-xs text-muted-foreground">Ao visualizar como outra pessoa, as preferências ficam somente leitura.</p>}
                            <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                                <span className="min-w-0">
                                    <span className="block text-xs font-semibold">Celular (WhatsApp)</span>
                                    <span className="block text-sm text-muted-foreground">
                                        {preferences.data.celular ? formatPhone(preferences.data.celular) : "Cadastre o seu celular para receber o resumo matinal"}
                                    </span>
                                </span>
                                {!readOnly && (
                                    <Link href="/perfil" className="shrink-0 text-xs font-medium text-primary hover:underline">
                                        Alterar no perfil
                                    </Link>
                                )}
                            </div>
                            <label className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                                <span className="text-sm">Receber o resumo matinal</span>
                                <Controller
                                    control={form.control}
                                    name="receberResumo"
                                    render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} disabled={readOnly} aria-label="Receber o resumo matinal" />}
                                />
                            </label>
                            {!readOnly && (
                                <div className="flex justify-end">
                                    <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
                                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                        Salvar
                                    </Button>
                                </div>
                            )}
                        </div>
                    </motion.form>
                )}
            </AnimatePresence>
        </section>
    )
}
