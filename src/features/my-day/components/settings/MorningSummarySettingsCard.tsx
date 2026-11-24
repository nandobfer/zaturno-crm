"use client"

import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { TimePicker } from "@/components/crm/time-picker"
import { ErrorState } from "@/components/feedback/ErrorState"
import { cn } from "@/lib/utils"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { WEEKDAYS, WEEKDAY_SHORT } from "../../constants"
import { useMorningSummarySettings, useSaveMorningSummarySettings } from "../../hooks/useMorningSummarySettings"
import { morningSummarySettingsSchema, type MorningSummarySettingsData, type MorningSummarySettingsInput } from "../../schemas"
import type { MorningSummarySettingsDto } from "../../types"
import { weekdaysText } from "../../utils/morning-summary-schedule"
import { MorningSummaryTemplateSection } from "./MorningSummaryTemplateSection"
import { SendingNumberField } from "@/features/whatsapp/numbers/components/SendingNumberField"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

const toForm = (settings: MorningSummarySettingsDto): MorningSummarySettingsInput => ({
    ativo: settings.ativo,
    horario: settings.horario,
    dias: settings.dias,
    whatsappNumberId: settings.whatsappNumberId,
    template: settings.template ? { templateId: settings.template.templateId, variaveis: settings.template.variaveis } : null,
})

/** Dias da semana como botões de alternar (seleção múltipla). */
function WeekdayToggles({ value, onChange, disabled }: { value: number[]; onChange: (dias: number[]) => void; disabled: boolean }) {
    return (
        <div role="group" aria-label="Dias da semana" className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((day) => {
                const on = value.includes(day)
                return (
                    <motion.button
                        key={day}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        aria-pressed={on}
                        disabled={disabled}
                        onClick={() => onChange(on ? value.filter((item) => item !== day) : [...value, day])}
                        className={cn("h-10 rounded-md border text-xs font-semibold transition-colors disabled:opacity-60", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}
                    >
                        {WEEKDAY_SHORT[day]}
                    </motion.button>
                )
            })}
        </div>
    )
}

/**
 * Configurações › Carteira › Resumo matinal (issue #90): ligado, horário, dias, o número de envio (ZC-37) e o template para quem está fora
 * da janela de 24 h. Padrão: ligado, 07:00, de segunda a sexta. Somente leitura sem
 * `settings.portfolio.morning_summary`; a alteração é auditada.
 */
export function MorningSummarySettingsCard() {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.morning_summary")
    const settings = useMorningSummarySettings()
    const save = useSaveMorningSummarySettings()
    const form = useForm<MorningSummarySettingsInput, unknown, MorningSummarySettingsData>({ resolver: zodResolver(morningSummarySettingsSchema), values: settings.data ? toForm(settings.data) : undefined, mode: "onChange" })
    const [ativo, horario, dias, numberId] = useWatch({ control: form.control, name: ["ativo", "horario", "dias", "whatsappNumberId"] })
    const { errors } = form.formState
    const submit = form.handleSubmit((input) => save.mutate(input))
    const state = settings.isLoading ? "loading" : settings.isError || !settings.data ? "error" : "ready"
    const businessName = me?.empresas.find((item) => item.slug === slug)?.nome ?? ""

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="resumo-matinal-title">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && <Skeleton className="h-28 w-full" aria-label="Carregando o Resumo matinal" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar o Resumo matinal" onRetry={() => void settings.refetch()} />}
                    {state === "ready" && (
                        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <h2 id="resumo-matinal-title" className="text-sm font-semibold">
                                        Resumo matinal
                                    </h2>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {ativo
                                            ? `Às ${horario || "--:--"}, ${weekdaysText(dias ?? [])}, cada vendedor recebe pelo número de envio os compromissos do dia, as tarefas até hoje e quem atender hoje. Sem nada para o dia, não recebe.`
                                            : "Desligado: ninguém recebe o resumo no WhatsApp. O Meu dia continua na tela."}
                                    </p>
                                </div>
                                <Controller
                                    control={form.control}
                                    name="ativo"
                                    render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!canEdit} aria-label={field.value ? "Desligar o Resumo matinal" : "Ligar o Resumo matinal"} />}
                                />
                            </div>
                            <AnimatePresence initial={false}>
                                {ativo && (
                                    <motion.div key="fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="space-y-4 overflow-hidden">
                                        <div className={FORM_GRID}>
                                            <Field labelClassName="text-xs font-semibold" id="resumo-horario" label="Horário" error={errors.horario?.message}>
                                                <Controller control={form.control} name="horario" render={({ field }) => <TimePicker id="resumo-horario" value={field.value} onChange={field.onChange} step={15} disabled={!canEdit} />} />
                                            </Field>
                                            <Field labelClassName="text-xs font-semibold" id="resumo-dias" label="Dias" error={errors.dias?.message}>
                                                <Controller control={form.control} name="dias" render={({ field }) => <WeekdayToggles value={field.value} onChange={field.onChange} disabled={!canEdit} />} />
                                            </Field>
                                        </div>
                                        <Controller
                                            control={form.control}
                                            name="whatsappNumberId"
                                            render={({ field }) => (
                                                <SendingNumberField
                                                    value={field.value ?? null}
                                                    onChange={(next) => {
                                                        if (next === field.value) return
                                                        // Cada WABA tem os seus templates: trocar o número limpa o template.
                                                        if (field.value) form.setValue("template", null, { shouldDirty: true })
                                                        field.onChange(next)
                                                    }}
                                                    disabled={!canEdit}
                                                    error={errors.whatsappNumberId?.message}
                                                    aviso={settings.data!.avisoNumero}
                                                />
                                            )}
                                        />
                                        <Controller
                                            control={form.control}
                                            name="template"
                                            render={({ field }) => (
                                                <MorningSummaryTemplateSection
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    saved={settings.data!.template}
                                                    canEdit={canEdit}
                                                    businessName={businessName}
                                                    numberId={numberId ?? null}
                                                />
                                            )}
                                        />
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
