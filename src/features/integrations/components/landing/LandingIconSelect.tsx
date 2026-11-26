"use client"

import { Controller, type FieldPath } from "react-hook-form"
import { Select } from "@/components/zaturno/select"
import { LANDING_FEATURE_ICON_LABELS, LANDING_FEATURE_ICONS } from "@/features/landing/constants"
import type { LandingForm, LandingFormApi } from "./landing-form"

const ICON_OPTIONS = LANDING_FEATURE_ICONS.map((value) => ({ value, label: LANDING_FEATURE_ICON_LABELS[value] }))

/** Ícone de um recurso ou passo: a lista fixa ficou longa (ZC-58), então é um seletor do DS, não abas de opção. */
export function LandingIconSelect({ form, name, label, disabled }: { form: LandingFormApi; name: FieldPath<LandingForm>; label: string; disabled?: boolean }) {
    return (
        <Controller
            control={form.control}
            name={name}
            render={({ field, fieldState }) => (
                <Select label={label} options={ICON_OPTIONS} value={String(field.value ?? "")} onValueChange={field.onChange} disabled={disabled} error={fieldState.error?.message} className="w-full" />
            )}
        />
    )
}
