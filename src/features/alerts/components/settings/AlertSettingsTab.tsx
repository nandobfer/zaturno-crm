"use client"

import { useMemo } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ErrorState } from "@/components/feedback/ErrorState"
import { apiErrorMessage } from "@/lib/api"
import { usePermissions } from "@/features/users/hooks/usePermissions"
import { ACTIVE_ALERT_TYPES, ALERT_GROUPS, ALERT_GROUP_LABELS, ALERT_TYPE_DEFS, isActiveAlertType } from "../../constants"
import { alertSettingsInputSchema, type AlertSettingsInput } from "../../schemas"
import type { AlertSettingsDto } from "../../types"
import { useAlertSettings, useSaveAlertSettings } from "../../hooks/useAlerts"
import { AlertTypeSettingRow } from "./AlertTypeSettingRow"
import { DEFAULT_COST_ALERT_CONFIG } from "@/features/whatsapp/costs/alert-config"

const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.18 } }

function formValues(settings: AlertSettingsDto): AlertSettingsInput {
    const byType = new Map(settings.tipos.map((item) => [item.tipo, item]))
    const cost = byType.get("custo_whatsapp")
    return {
        tipos: {
            ...(Object.fromEntries(
                ACTIVE_ALERT_TYPES.filter((tipo) => tipo !== "custo_whatsapp").map((tipo) => {
                    const item = byType.get(tipo)
                    return [tipo, { ...(tipo==="marketing_queda"?{volume:item?.volume??30}:{}),ligado: item?.ligado ?? ALERT_TYPE_DEFS[tipo].padraoLigado??true, prazo: item?.prazo ?? ALERT_TYPE_DEFS[tipo].prazoPadrao ?? 0 }]
                }),
            ) as Omit<AlertSettingsInput["tipos"], "custo_whatsapp">),
            // Custo do WhatsApp (ZC-45): liga/desliga e a configuração própria.
            custo_whatsapp: { ligado: cost?.ligado ?? false, config: cost?.config ?? DEFAULT_COST_ALERT_CONFIG },
        },
    }
}

/** Aba "Alertas" das configurações (#166): quais alertas a empresa usa e o prazo de cada um. */
export function AlertSettingsTab() {
    const settings = useAlertSettings()
    return (
        <AnimatePresence mode="wait" initial={false}>
            {settings.isLoading ? (
                <motion.div key="loading" {...fade} className="space-y-3" aria-busy="true" aria-label="Carregando a configuração dos alertas">
                    <Skeleton className="h-48 w-full" />
                    <Skeleton className="h-32 w-full" />
                </motion.div>
            ) : settings.isError || !settings.data ? (
                <motion.div key="error" {...fade}>
                    <ErrorState title="Não foi possível carregar a configuração dos alertas" description={apiErrorMessage(settings.error, "Tente novamente.")} onRetry={() => void settings.refetch()} />
                </motion.div>
            ) : (
                <motion.div key="content" {...fade}>
                    <AlertSettingsForm settings={settings.data} />
                </motion.div>
            )}
        </AnimatePresence>
    )
}

function AlertSettingsForm({ settings }: { settings: AlertSettingsDto }) {
    const { can } = usePermissions()
    const canEdit = can("settings.alerts.edit")
    const save = useSaveAlertSettings()
    const values = useMemo(() => formValues(settings), [settings])
    const form = useForm<AlertSettingsInput>({ resolver: zodResolver(alertSettingsInputSchema), values, mode: "onChange" })
    const watched = useWatch({ control: form.control, name: "tipos" })
    const submit = form.handleSubmit((input) => save.mutate(input))

    return (
        <form onSubmit={submit} noValidate className="space-y-3">
            {ALERT_GROUPS.map((grupo) => {
                const items = settings.tipos.filter((item) => item.grupo === grupo)
                if (!items.length) return null
                return (
                    <section key={grupo} className="rounded-md border bg-card p-4" aria-labelledby={`alertas-${grupo}-title`}>
                        <h2 id={`alertas-${grupo}-title`} className="text-sm font-semibold">
                            {ALERT_GROUP_LABELS[grupo].titulo}
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">{ALERT_GROUP_LABELS[grupo].descricao}</p>
                        <ul className="mt-2 divide-y">
                            {items.map((item) => (
                                <AlertTypeSettingRow
                                    key={item.tipo}
                                    item={item}
                                    control={form.control}
                                    register={form.register}
                                    errors={form.formState.errors}
                                    ligado={isActiveAlertType(item.tipo) ? (watched?.[item.tipo]?.ligado ?? false) && item.disponivel : false}
                                    canEdit={canEdit}
                                />
                            ))}
                        </ul>
                    </section>
                )
            })}
            {canEdit && (
                <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="outline" disabled={save.isPending || !form.formState.isDirty} onClick={() => form.reset(values)}>
                        Descartar alterações
                    </Button>
                    <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                        Salvar alertas
                    </Button>
                </div>
            )}
        </form>
    )
}
