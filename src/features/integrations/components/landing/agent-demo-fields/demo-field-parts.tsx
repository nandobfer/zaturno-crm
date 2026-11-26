"use client"

import type { ReactNode } from "react"
import { Controller, type FieldPath } from "react-hook-form"
import { IconButton } from "@/components/zaturno/button"
import { Switch } from "@/components/zaturno/switch"
import { TextField } from "@/components/zaturno/text-field"
import type { DragHandleProps } from "@/components/crm/sortable-list"
import type { LandingForm, LandingFormApi } from "../landing-form"

/** Item de um roteiro de demonstração: alça de arraste, campos e remover (travado no mínimo). */
export function DemoItemRow({ drag, children, removeLabel, minLabel, canRemove, disabled, onRemove }: { drag: DragHandleProps; children: ReactNode; removeLabel: string; minLabel: string; canRemove: boolean; disabled?: boolean; onRemove: () => void }) {
    return (
        <div className="flex items-start gap-150 rounded-100 border border-default bg-surface p-150">
            <span className="pt-100">{drag.handle}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-200">{children}</div>
            <IconButton icon="trash-2" label={canRemove ? removeLabel : minLabel} appearance="subtle" size="sm" disabled={disabled || !canRemove} onClick={onRemove} />
        </div>
    )
}

/** Nota de 0 a 100 (número inteiro). */
export function DemoScoreField({ form, name, label, disabled }: { form: LandingFormApi; name: FieldPath<LandingForm>; label: string; disabled?: boolean }) {
    const error = form.getFieldState(name, form.formState).error?.message
    return <TextField id={`landing-${name.replace(/\./g, "-")}`} type="number" inputMode="numeric" min={0} max={100} step={1} label={label} disabled={disabled} error={error} {...form.register(name, { valueAsNumber: true })} />
}

/** Interruptor de um item do roteiro (indicado, aprovada). */
export function DemoSwitchField({ form, name, label, disabled }: { form: LandingFormApi; name: FieldPath<LandingForm>; label: string; disabled?: boolean }) {
    return (
        <Controller
            control={form.control}
            name={name}
            render={({ field }) => <Switch label={label} checked={field.value === true} disabled={disabled} onCheckedChange={(checked) => field.onChange(checked)} />}
        />
    )
}
