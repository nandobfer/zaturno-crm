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
import { InDevelopment } from "@/components/feedback/InDevelopment"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"
import { useCompanySlug } from "@/features/companies/hooks/useCompanySlug"
import { useCurrentUser } from "@/features/users/hooks/useCurrentUser"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { VISIT_REMINDER_CATALOG } from "@/features/whatsapp/template-mapping/catalogs"
import { NotificationTemplateSection } from "@/features/whatsapp/template-mapping/components/NotificationTemplateSection"
import { useSaveVisitSettings, useVisitReminderTemplates, useVisitSettings } from "../../hooks/useVisitSettings"
import { visitSettingsSchema, type VisitSettingsData, type VisitSettingsInput } from "../../schemas"
import type { VisitSettingsDto } from "../../types"
import { resolveVisitReminderSource, VISIT_REMINDER_EXAMPLE, type VisitReminderSourceType } from "../../utils/visit-reminder"
import { VisitFormBuilder } from "./VisitFormBuilder"
import { VisitReasonsField } from "./VisitReasonsField"
import { SendingNumberField } from "@/features/whatsapp/numbers/components/SendingNumberField"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }
const LEVEL_LABEL = { alta: "Alta", media: "Média", baixa: "Baixa", sem_compra: "Sem compra" } as const

const toForm = (settings: VisitSettingsDto): VisitSettingsInput => ({
    ativo: settings.ativo,
    raioMetros: settings.raioMetros,
    checkinAtrasado: settings.checkinAtrasado,
    ciclo: settings.ciclo,
    motivosSemVenda: settings.motivosSemVenda,
    formulario: settings.formulario,
    lembreteTemplate: settings.lembreteTemplate ? { templateId: settings.lembreteTemplate.templateId, variaveis: settings.lembreteTemplate.variaveis } : null,
    whatsappNumberId: settings.whatsappNumberId,
})

const numberValue = (raw: string) => (raw === "" ? (Number.NaN as number) : Number(raw))

/**
 * Configurações › Carteira › Visitas (issue #51): ligar (padrão: desligado), raio do check-in, ciclo de visita por
 * importância, motivos de "Sem venda", formulário da visita, o número de envio (ZC-37) e o template do lembrete da
 * visita esquecida.
 * Somente leitura sem `settings.portfolio.visits`; a alteração é auditada. Desligar não apaga as visitas.
 */
export function VisitSettingsCard() {
    const slug = useCompanySlug()
    const { data: me } = useCurrentUser()
    const { can } = usePermissions()
    const canEdit = can("settings.portfolio.visits")
    const settings = useVisitSettings()
    const save = useSaveVisitSettings()
    const form = useForm<VisitSettingsInput, unknown, VisitSettingsData>({ resolver: zodResolver(visitSettingsSchema), values: settings.data ? toForm(settings.data) : undefined, mode: "onChange" })
    const [ativo, numberId] = useWatch({ control: form.control, name: ["ativo", "whatsappNumberId"] })
    const templates = useVisitReminderTemplates(canEdit, numberId ?? null)
    const { errors } = form.formState
    const submit = form.handleSubmit((input) => save.mutate(input))
    const state = settings.isLoading ? "loading" : settings.isError || !settings.data ? "error" : "ready"
    const businessName = me?.empresas.find((item) => item.slug === slug)?.nome ?? ""

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="visitas-title">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={state} {...fade}>
                    {state === "loading" && <Skeleton className="h-28 w-full" aria-label="Carregando as Visitas" />}
                    {state === "error" && <ErrorState title="Não foi possível carregar as Visitas" onRetry={() => void settings.refetch()} />}
                    {state === "ready" && (
                        <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <h2 id="visitas-title" className="text-sm font-semibold">
                                        Visitas
                                    </h2>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        {ativo
                                            ? "Os vendedores fazem check-in e check-out nas visitas presenciais, a Agenda ganha o compromisso Visita e a carteira mostra a visita vencida."
                                            : "Desligado: sem check-in, compromisso Visita nem ciclo de visita. As visitas já registradas continuam no histórico do cliente."}
                                    </p>
                                </div>
                                <Controller control={form.control} name="ativo" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!canEdit} aria-label={field.value ? "Desligar Visitas" : "Ligar Visitas"} />} />
                            </div>
                            <AnimatePresence initial={false}>
                                {ativo && (
                                    <motion.div key="fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="space-y-5 overflow-hidden">
                                        <div className={FORM_GRID}>
                                            <Field labelClassName="text-xs font-semibold" id="visita-raio" label="Raio do check-in (metros)" error={errors.raioMetros?.message} hint="Fora do raio, o vendedor informa o motivo.">
                                                <Input id="visita-raio" type="number" inputMode="numeric" disabled={!canEdit} {...form.register("raioMetros", { setValueAs: (raw: string) => numberValue(String(raw)) })} />
                                            </Field>
                                        </div>
                                        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
                                            <div className="min-w-0 flex-1">
                                                <p id="visita-checkin-atrasado" className="text-xs font-semibold">
                                                    Check-in em visita não realizada
                                                </p>
                                                <p className="mt-0.5 text-xs text-muted-foreground">Ligado: o vendedor pode fazer o check-in atrasado. Desligado: precisa reagendar o compromisso.</p>
                                            </div>
                                            <Controller control={form.control} name="checkinAtrasado" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} disabled={!canEdit} aria-labelledby="visita-checkin-atrasado" />} />
                                        </div>
                                        <fieldset className="space-y-2">
                                            <legend className="text-xs font-semibold">Ciclo de visita por importância (dias)</legend>
                                            <p className="text-xs text-muted-foreground">Prazo máximo entre duas visitas. Passou, o cliente aparece com &quot;Visita vencida&quot;.</p>
                                            <div className="grid gap-4 sm:grid-cols-4">
                                                {IMPORTANCE_LEVELS.map((level) => (
                                                    <Field key={level} labelClassName="text-xs font-semibold" id={`visita-ciclo-${level}`} label={LEVEL_LABEL[level]} error={errors.ciclo?.[level]?.message}>
                                                        <Input id={`visita-ciclo-${level}`} type="number" inputMode="numeric" disabled={!canEdit} {...form.register(`ciclo.${level}`, { setValueAs: (raw: string) => numberValue(String(raw)) })} />
                                                    </Field>
                                                ))}
                                            </div>
                                        </fieldset>
                                        <Controller control={form.control} name="motivosSemVenda" render={({ field }) => <VisitReasonsField value={field.value} onChange={field.onChange} canEdit={canEdit} error={errors.motivosSemVenda?.message ?? errors.motivosSemVenda?.root?.message} />} />
                                        <Controller control={form.control} name="formulario" render={({ field }) => <VisitFormBuilder value={field.value as never} onChange={field.onChange} canEdit={canEdit} error={errors.formulario?.message ?? errors.formulario?.root?.message} />} />
                                        <Controller
                                            control={form.control}
                                            name="whatsappNumberId"
                                            render={({ field }) => (
                                                <SendingNumberField
                                                    label="Número de envio do lembrete"
                                                    value={field.value ?? null}
                                                    onChange={(next) => {
                                                        if (next === field.value) return
                                                        // Cada WABA tem os seus templates: trocar o número limpa o template.
                                                        if (field.value) form.setValue("lembreteTemplate", null, { shouldDirty: true })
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
                                            name="lembreteTemplate"
                                            render={({ field }) => (
                                                <NotificationTemplateSection<VisitReminderSourceType>
                                                    id="visita-lembrete-template"
                                                    value={field.value}
                                                    onChange={(next) => field.onChange(next)}
                                                    savedName={settings.data!.lembreteTemplate?.name ?? null}
                                                    canEdit={canEdit}
                                                    businessName={businessName}
                                                    list={templates}
                                                    catalog={VISIT_REMINDER_CATALOG}
                                                    resolve={(source) => resolveVisitReminderSource(source, VISIT_REMINDER_EXAMPLE)}
                                                    listLabel="Templates aprovados para o lembrete da visita"
                                                    hint={{
                                                        withTemplate: "Visita aberta há 4 horas: quem conversou com o número de envio nas últimas 24 h recebe o lembrete em texto; os demais recebem este template. O aviso no CRM sai sempre.",
                                                        withoutTemplate: "Visita aberta há 4 horas: sem template, o lembrete no WhatsApp só chega a quem conversou com o número de envio nas últimas 24 h. O aviso no CRM sai sempre.",
                                                    }}
                                                />
                                            )}
                                        />
                                        <InDevelopment title="Relato da visita pelos canais" dependency="Fechar a visita por voz, WhatsApp ou Telegram depende do Registro por voz e WhatsApp (#92)." />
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
