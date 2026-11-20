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
import { saleTrialSettingsSchema, type SaleTrialSettingsInput } from "../../schemas"
import { useSaleTrialSettings, useSaveSaleTrialSettings } from "../../hooks/useReturnSettings"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

/**
 * Configurações › Carteira › Prazo para vender cliente do Bolsão (issue #245): ligado, dias para vender e
 * dias de aviso (menores que os dias para vender). Padrão: ligado, 15 dias, aviso 3 dias antes. Mesmas
 * permissões da Devolução ao Bolsão: somente leitura sem `settings.portfolio.return`.
 */
export function SaleTrialSettingsCard() {
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.return")
    const settings = useSaleTrialSettings()
    const save = useSaveSaleTrialSettings()
    const form = useForm<SaleTrialSettingsInput>({ resolver: zodResolver(saleTrialSettingsSchema), values: settings.data, mode: "onChange" })
    const [ativo, dias] = useWatch({ control: form.control, name: ["ativo", "dias"] })
    const { errors } = form.formState
    const submit = form.handleSubmit((input) => save.mutate(input))
    const state = settings.isLoading ? "loading" : settings.isError || !settings.data ? "error" : "ready"

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="teste-bolsao-title">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && <Skeleton className="h-28 w-full" aria-label="Carregando o prazo para vender cliente do Bolsão" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar o prazo para vender cliente do Bolsão" onRetry={() => void settings.refetch()} />}
                    {state === "ready" && (
                        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <h2 id="teste-bolsao-title" className="text-sm font-semibold">
                                        Prazo para vender cliente do Bolsão
                                    </h2>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        O cliente que sai do Bolsão volta para lá se não houver venda em {Number.isFinite(dias) ? dias : "X"} dias. Vendedor e gerente são avisados antes.
                                    </p>
                                </div>
                                <Controller
                                    control={form.control}
                                    name="ativo"
                                    render={({ field }) => (
                                        <Switch
                                            checked={field.value}
                                            onCheckedChange={field.onChange}
                                            disabled={!canEdit}
                                            aria-label={field.value ? "Desligar o prazo para vender cliente do Bolsão" : "Ligar o prazo para vender cliente do Bolsão"}
                                        />
                                    )}
                                />
                            </div>
                            <AnimatePresence initial={false}>
                                {ativo && (
                                    <motion.div key="fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                                        <div className={FORM_GRID}>
                                            <Field labelClassName="text-xs font-semibold" id="teste-bolsao-dias" label="Dias para vender" error={errors.dias?.message}>
                                                <Input id="teste-bolsao-dias" type="number" inputMode="numeric" min={1} step={1} disabled={!canEdit} {...form.register("dias", { valueAsNumber: true })} />
                                            </Field>
                                            <Field labelClassName="text-xs font-semibold" id="teste-bolsao-aviso" label="Avisar quantos dias antes" error={errors.diasAviso?.message}>
                                                <Input id="teste-bolsao-aviso" type="number" inputMode="numeric" min={1} step={1} disabled={!canEdit} {...form.register("diasAviso", { valueAsNumber: true, deps: ["dias"] })} />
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
