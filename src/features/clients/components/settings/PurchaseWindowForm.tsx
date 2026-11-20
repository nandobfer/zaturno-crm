"use client"

import { useEffect, type ReactNode } from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import type { PurchaseWindow } from "../../constants"
import { purchaseWindowSchema } from "../../schemas"
import { PurchaseWindowSlider, RiskBandSwitch } from "./PurchaseWindowSlider"
import { FieldMessage } from "@/components/crm/field"

interface PurchaseWindowFormProps {
    value: PurchaseWindow
    disabled?: boolean
    saving?: boolean
    onSubmit: (value: PurchaseWindow) => Promise<unknown>
    /** Ação ao lado de "Salvar" (ex.: voltar ao padrão / à regra da empresa). */
    extra?: ReactNode
    /** Cabeçalho com o interruptor da faixa "Em risco" à direita. Padrão: "Prazos". */
    header?: (riskSwitch: ReactNode) => ReactNode
}

const defaultHeader = (riskSwitch: ReactNode) => (
    <div className="flex items-center justify-between gap-2 pb-2">
        <span className="text-sm font-medium">Prazos</span>
        {riskSwitch}
    </div>
)

/** Os dois prazos da situação de compra (mesmo schema da API) na régua: ativo até X meses, inativo depois de Y. */
export function PurchaseWindowForm({ value, disabled = false, saving = false, onSubmit, extra, header = defaultHeader }: PurchaseWindowFormProps) {
    const form = useForm<PurchaseWindow>({ resolver: zodResolver(purchaseWindowSchema), defaultValues: value, mode: "onChange" })
    const { control, formState, reset, setValue } = form

    // Por valor (não pela referência): o pai recria o objeto a cada render e desfaria o ajuste em curso.
    useEffect(() => reset({ ativoMeses: value.ativoMeses, inativoMeses: value.inativoMeses }), [value.ativoMeses, value.inativoMeses, reset])

    const [ativoMeses, inativoMeses] = useWatch({ control, name: ["ativoMeses", "inativoMeses"] })
    const change = (next: PurchaseWindow) => {
        setValue("ativoMeses", next.ativoMeses, { shouldDirty: true })
        setValue("inativoMeses", next.inativoMeses, { shouldDirty: true, shouldValidate: true })
    }
    const error = formState.errors.inativoMeses?.message ?? formState.errors.ativoMeses?.message

    return (
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3" noValidate>
            {header(<RiskBandSwitch value={{ ativoMeses, inativoMeses }} onChange={change} disabled={disabled} />)}
            <PurchaseWindowSlider value={{ ativoMeses, inativoMeses }} onChange={change} disabled={disabled} />
            <FieldMessage message={error} />
            {!disabled && (
                <div className="flex flex-wrap justify-end gap-2">
                    {extra}
                    <Button type="submit" size="sm" appearance="primary" isLoading={saving} disabled={!formState.isDirty || !formState.isValid}>
                        Salvar
                    </Button>
                </div>
            )}
        </form>
    )
}
