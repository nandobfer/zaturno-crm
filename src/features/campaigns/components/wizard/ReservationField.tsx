"use client"

import { useFormContext } from "react-hook-form"
import { Field } from "@/components/crm/field"
import { Input } from "@/components/ui/input"
import { RESERVATION_HOURS_MAX, RESERVATION_HOURS_MIN } from "../../constants"
import type { CampaignData, CampaignInput } from "../../schemas"

/**
 * Tempo de reserva da conversa (issue #245): horas que a vendedora tem para responder o cliente que
 * respondeu à campanha antes de a conversa ir ao Bolsão. Inteiro de 1 a 72; padrão 24. Fica fixo a partir
 * da aprovação, como o resto da campanha.
 */
export function ReservationField({ readOnly }: { readOnly: boolean }) {
    const { register, formState } = useFormContext<CampaignInput, unknown, CampaignData>()
    const error = (formState.errors.alocacao as { reservaHoras?: { message?: string } } | undefined)?.reservaHoras?.message
    return (
        <Field
            id="alocacao-reserva-horas"
            label="Tempo de reserva da conversa (horas)"
            hint="Tempo que a vendedora tem para responder o cliente antes de a conversa ir para o Bolsão."
            error={error}
        >
            <Input
                id="alocacao-reserva-horas"
                type="number"
                inputMode="numeric"
                min={RESERVATION_HOURS_MIN}
                max={RESERVATION_HOURS_MAX}
                step={1}
                disabled={readOnly}
                {...register("alocacao.reservaHoras", { valueAsNumber: true })}
            />
        </Field>
    )
}
