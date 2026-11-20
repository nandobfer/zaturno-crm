"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/crm/field"
import { undeliveredDeadlineSchema, type UndeliveredDeadlineInput } from "@/features/dashboard-settings/schemas"
import type { DashboardSettingsDto } from "@/features/dashboard-settings/types"
import { settingsInput } from "@/features/dashboard-settings/utils"
import { useSaveDashboardSettings } from "../../hooks/useDashboardSettings"

/** Prazo para o relatório considerar "Enviado, não entregue" (antes dele: "aguardando entrega"). */
export function UndeliveredDeadlineCard({ settings, canEdit }: { settings: DashboardSettingsDto; canEdit: boolean }) {
    const save = useSaveDashboardSettings()
    const form = useForm<UndeliveredDeadlineInput>({
        resolver: zodResolver(undeliveredDeadlineSchema),
        values: { prazoNaoEntregueHoras: settings.prazoNaoEntregueHoras },
        mode: "onChange",
    })
    const error = form.formState.errors.prazoNaoEntregueHoras?.message
    const submit = form.handleSubmit((input) =>
        save.mutate({
            input: settingsInput(settings, { prazoNaoEntregueHoras: input.prazoNaoEntregueHoras }),
            successMessage: "Prazo atualizado.",
        }),
    )

    return (
        <section className="rounded-md border bg-card p-4" aria-labelledby="prazo-nao-entregue-title">
            <h2 id="prazo-nao-entregue-title" className="text-sm font-semibold">
                Mensagem não entregue
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
                Depois deste prazo sem confirmação de entrega pela Meta, o cliente passa de “Enviado, aguardando entrega” para “Enviado, não entregue” nos motivos de não contato.
            </p>
            <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3" noValidate>
                <Field labelClassName="text-xs font-semibold" id="prazo-nao-entregue" label="Prazo (horas)" error={error} className="min-w-[200px] flex-1 space-y-1.5">
                    <Input id="prazo-nao-entregue" type="number" inputMode="numeric" min={1} max={168} step={1} disabled={!canEdit} {...form.register("prazoNaoEntregueHoras", { valueAsNumber: true })} />
                </Field>
                {canEdit && (
                    <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
                        {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                        Salvar prazo
                    </Button>
                )}
            </form>
        </section>
    )
}
