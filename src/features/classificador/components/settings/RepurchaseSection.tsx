"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller } from "react-hook-form"
import { Label } from "@/components/zaturno/field"
import { TextField } from "@/components/zaturno/text-field"
import { OptionTabs } from "@/components/crm/option-tabs"
import { FORM_GRID } from "@/components/crm/form-grid"
import { SectionShell } from "@/features/sales-agent/components/settings/SectionShell"
import { REPURCHASE_LABELS, REPURCHASE_PERIODS, TOLERANCE_MAX } from "../../constants"
import { repurchaseSectionSchema, type RepurchaseSection as RepurchaseValues } from "../../schemas"
import type { ClassificadorSettingsDto } from "../../types"
import { ClassificationPreview } from "./ClassificationPreview"
import { useClassificadorSection } from "./useClassificadorSection"

const PERIOD_OPTIONS = REPURCHASE_PERIODS.map((value) => ({ value: String(value) as "12" | "24", label: `${value} meses` }))

/** Exemplo da regra com a tolerância em edição (frequência média de 90 dias). */
export function repurchaseExample(tolerancia: number): string {
    const margem = (90 * (Number(tolerancia) || 0)) / 100
    return `Exemplo: frequência média de 90 dias e tolerância de ${Number(tolerancia) || 0}%. O ${REPURCHASE_LABELS.momento.toLowerCase()} vai de ${Math.round(90 - margem)} a ${Math.round(90 + margem)} dias sem compra.`
}

/**
 * Aba Recompra: período da frequência média (o mesmo da #5), tolerância e o mínimo de compras para o
 * cliente ter ciclo (frequência calculada pelo CRM).
 */
export function RepurchaseSection({ settings, onDirtyChange }: { settings: ClassificadorSettingsDto; onDirtyChange: (dirty: boolean) => void }) {
    const { form, dirty, draft, submit, pending, undo } = useClassificadorSection<RepurchaseValues>({
        resolver: zodResolver(repurchaseSectionSchema),
        saved: settings.config.recompra,
        settings,
        onDirtyChange,
        toPatch: (values) => ({ recompra: values }),
        toDraft: (values, config) => ({ ...config, recompra: values }),
    })
    const errors = form.formState.errors
    const tolerancia = form.watch("tolerancia")

    return (
        <SectionShell
            title="Recompra"
            description="Compara os dias desde a última compra com a frequência média de compra do cliente: Sem ciclo, Aguardando, Momento de recompra ou Atrasado."
            dirty={dirty}
            pending={pending}
            onUndo={undo}
            onSave={() => void submit()}
        >
            <div className="space-y-1.5">
                <Label>Período da frequência</Label>
                <Controller control={form.control} name="periodoMeses" render={({ field }) => <OptionTabs value={String(field.value) as "12" | "24"} onChange={(next) => field.onChange(Number(next))} options={PERIOD_OPTIONS} aria-label="Período da frequência" />} />
            </div>
            <div className={FORM_GRID}>
                <TextField id="recompra-tolerancia" label={`Tolerância (0% a ${TOLERANCE_MAX}%)`} type="number" min={0} max={TOLERANCE_MAX} {...form.register("tolerancia", { valueAsNumber: true })} error={errors.tolerancia?.message} />
                <TextField id="recompra-minimo" label="Mínimo de compras para ter ciclo" type="number" min={2} max={12} {...form.register("minimoCompras", { valueAsNumber: true })} error={errors.minimoCompras?.message} />
            </div>
            <p className="text-xs text-muted-foreground">{repurchaseExample(tolerancia)}</p>
            <p className="text-xs text-muted-foreground">O mínimo de compras vale para a frequência calculada pelo CRM a partir das compras guardadas.</p>
            <ClassificationPreview draft={draft} />
        </SectionShell>
    )
}
