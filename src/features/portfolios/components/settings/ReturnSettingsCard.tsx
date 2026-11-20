"use client"

import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ErrorState } from "@/components/feedback/ErrorState"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { returnSettingsSchema, type ReturnSettingsInput } from "../../schemas"
import { useReturnSettings, useSaveReturnSettings } from "../../hooks/useReturnSettings"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Configurações › Carteira › Devolução ao Bolsão (issue #88): ligada, dias sem contato e dias de aviso
 * (menores que os dias sem contato). Padrão: ligada, 90 dias, aviso 15 dias antes. Somente leitura sem
 * `settings.portfolio.return`.
 */
export function ReturnSettingsCard() {
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.return")
    const settings = useReturnSettings()
    const save = useSaveReturnSettings()
    const form = useForm<ReturnSettingsInput>({ resolver: zodResolver(returnSettingsSchema), values: settings.data, mode: "onChange" })
    const [ativa, dias] = useWatch({ control: form.control, name: ["ativa", "diasSemContato"] })
    const { errors } = form.formState
    const submit = form.handleSubmit((input) => save.mutate(input))
    const state = settings.isLoading ? "loading" : settings.isError || !settings.data ? "error" : "ready"

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="devolucao-bolsao-title">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && <Skeleton className="h-28 w-full" aria-label="Carregando a Devolução ao Bolsão" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar a Devolução ao Bolsão" onRetry={() => void settings.refetch()} />}
                    {state === "ready" && (
                        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <h2 id="devolucao-bolsao-title" className="text-sm font-semibold">
                                        Devolução ao Bolsão
                                    </h2>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        O cliente volta ao Bolsão depois de {Number.isFinite(dias) ? dias : "X"} dias sem contato nem compra. Vendedor e gerente são avisados antes.
                                    </p>
                                </div>
                                <Controller
                                    control={form.control}
                                    name="ativa"
                                    render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!canEdit} aria-label={field.value ? "Desligar a Devolução ao Bolsão" : "Ligar a Devolução ao Bolsão"} />}
                                />
                            </div>
                            <AnimatePresence initial={false}>
                                {ativa && (
                                    <motion.div key="fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                                        <div className={FORM_GRID}>
                                            <Field labelClassName="text-xs font-semibold" id="devolucao-dias" label="Dias sem contato" error={errors.diasSemContato?.message}>
                                                <Input id="devolucao-dias" type="number" inputMode="numeric" min={1} step={1} disabled={!canEdit} {...form.register("diasSemContato", { valueAsNumber: true })} />
                                            </Field>
                                            <Field labelClassName="text-xs font-semibold" id="devolucao-aviso" label="Avisar quantos dias antes" error={errors.diasAviso?.message}>
                                                <Input id="devolucao-aviso" type="number" inputMode="numeric" min={1} step={1} disabled={!canEdit} {...form.register("diasAviso", { valueAsNumber: true, deps: ["diasSemContato"] })} />
                                            </Field>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            {canEdit && (
                                <div className="flex justify-end">
                                    <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
                                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                                        Salvar
                                    </Button>
                                </div>
                            )}
                        </form>
                    )}
                </motion.div>
            </AnimatePresence>
        </section>
    )
}
