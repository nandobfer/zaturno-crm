"use client"

import { TextField } from "@/components/zaturno/text-field"
import { SUBSCRIBE_BUTTON_TEXT_MAX } from "@/features/billing/constants"
import { subscribeButtonTextSchema } from "@/features/plans/schemas"

/** "Texto do botão de assinatura" dos cards de plano (ZC-23): 1 a 30 caracteres, padrão "Assinar". Faz parte do rascunho único. */
export function SubscribeButtonTextField({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
    const parsed = subscribeButtonTextSchema.safeParse(value)
    return (
        <TextField
            id="plans-subscribe-text"
            label="Texto do botão de assinatura"
            helperText={`Aparece nos cards de plano da página inicial e do app. Até ${SUBSCRIBE_BUTTON_TEXT_MAX} caracteres.`}
            maxLength={SUBSCRIBE_BUTTON_TEXT_MAX}
            value={value}
            disabled={disabled}
            error={parsed.success ? undefined : parsed.error.issues[0]?.message}
            onChange={(event) => onChange(event.target.value)}
        />
    )
}
