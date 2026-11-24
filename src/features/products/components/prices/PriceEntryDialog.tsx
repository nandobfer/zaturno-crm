"use client"

import { useEffect, useMemo } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { Select } from "@/components/zaturno/select"
import { DatePicker } from "@/components/crm/date-picker"
import { FORM_GRID } from "@/components/crm/form-grid"
import { MoneyInput } from "@/components/crm/money-input"
import { apiErrorCode, apiErrorDetails, apiErrorMessage } from "@/lib/api"
import { UF_OPTIONS } from "@/lib/constants/ufs"
import { Field } from "@/components/crm/field"
import { brl } from "@/features/offers/components/shared/PriceTag"
import { brasiliaDay } from "@/features/offers/constants"
import { BASE_CONDITION, conditionTotal } from "../../pricing"
import type { ProductPriceData, ProductPriceInput } from "../../schemas"
import type { PaymentConditionDto } from "../../types"
import { useSetProductPrice } from "../../hooks/useProducts"
import { dayLabel, ufLabel } from "../../utils/price-groups"
import { priceEntryResolver } from "./price-entry-resolver"

const FORM_ID = "price-entry-form"

interface PriceEntryDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    productId: string
    /** Produto ativo: à vista 0 = grátis (ZC-35); nas demais condições, 0 é recusado (#54). */
    ativo: boolean
    conditions: PaymentConditionDto[]
    /** UF em edição (travada) e os valores de partida; sem `uf`, escolhe uma UF nova. */
    initial: { uf?: string; valores?: Record<string, number> }
    /** UFs que já têm preço (fora da lista ao adicionar). */
    usedUfs: string[]
}

/**
 * Grava o preço de uma UF a partir de um dia (hoje ou agendado). Mesmo schema e regra da API: nas
 * condições além do à vista, vazio = sem preço e o produto ativo não aceita R$ 0,00; à vista 0 = grátis.
 */
export function PriceEntryDialog({ open, onOpenChange, productId, ativo, conditions, initial, usedUfs }: PriceEntryDialogProps) {
    const save = useSetProductPrice(productId)
    const today = brasiliaDay(new Date())
    const resolver = useMemo(() => priceEntryResolver(ativo), [ativo])
    const form = useForm<ProductPriceInput, unknown, ProductPriceData>({ resolver, mode: "onChange" })
    const valores = useWatch({ control: form.control, name: "valores" }) ?? {}
    const { errors } = form.formState
    const isNewUf = !initial.uf
    const freeUfs = UF_OPTIONS.filter((option) => !usedUfs.includes(option.sigla)).map((option) => ({ value: option.sigla, label: `${option.sigla} · ${option.nome}` }))

    useEffect(() => {
        if (open) form.reset({ uf: initial.uf ?? "", vigenteDesde: today, valores: Object.fromEntries(conditions.map((item) => [item.chave, initial.valores?.[item.chave] ?? (item.chave === BASE_CONDITION ? 0 : null)])) })
    }, [open, initial, conditions, form, today])

    const submit = form.handleSubmit(async (data) => {
        try {
            await save.mutateAsync(data)
            toast.success(data.vigenteDesde === today ? `Preço de ${ufLabel(data.uf)} atualizado` : `Preço de ${ufLabel(data.uf)} agendado para ${dayLabel(data.vigenteDesde)}`)
            onOpenChange(false)
        } catch (error) {
            if (apiErrorCode(error) === "PRICE_DATE_IN_PAST") form.setError("vigenteDesde", { message: apiErrorMessage(error) })
            else if (apiErrorCode(error) === "PRICE_NOT_POSITIVE") {
                const chave = apiErrorDetails<{ campo?: string }>(error)?.campo
                if (chave) form.setError(`valores.${chave}`, { message: apiErrorMessage(error) })
                else toast.error(apiErrorMessage(error))
            }
            else toast.error(apiErrorMessage(error, "Não foi possível salvar o preço"))
        }
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon="calendar-clock"
            title={isNewUf ? "Preço para uma UF" : `Novo preço · ${ufLabel(initial.uf!)}`}
            description="Vale a partir da data escolhida. Data futura fica agendada e entra sozinha; o preço atual continua no histórico."
            className="max-w-2xl"
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)} disabled={save.isPending}>
                        Cancelar
                    </Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={save.isPending} className="min-w-28">
                        Salvar preço
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} noValidate>
                <div className="space-y-4 py-2">
                    <div className={FORM_GRID}>
                        {isNewUf && (
                            <Controller
                                control={form.control}
                                name="uf"
                                render={({ field }) => (
                                    <Select id="price-uf" label="UF" options={freeUfs} placeholder="Escolha a UF" value={field.value} onValueChange={field.onChange} error={errors.uf?.message} />
                                )}
                            />
                        )}
                        <Field label="A partir de" id="price-desde" error={errors.vigenteDesde?.message} hint="Hoje ou uma data futura (agendado).">
                            <Controller
                                control={form.control}
                                name="vigenteDesde"
                                render={({ field }) => <DatePicker id="price-desde" value={field.value} onChange={field.onChange} disabled={{ before: new Date(`${today}T12:00:00`) }} fromDate={new Date(`${today}T12:00:00`)} />}
                            />
                        </Field>
                    </div>
                    <div className={FORM_GRID}>
                        {conditions.map((condition) => {
                            const isBase = condition.chave === BASE_CONDITION
                            const valor = Number(valores[condition.chave] ?? 0)
                            const parcelado = condition.parcelas > 1
                            const hint = isBase ? "Preço cheio: as ofertas dão desconto sobre ele. R$ 0,00 = grátis." : valor > 0 && parcelado ? `${condition.valorInformado === "parcela" ? `${condition.parcelas}x de ${brl(valor)} = ${brl(conditionTotal(valor, condition))}` : `${brl(valor)} em ${condition.parcelas}x de ${brl(valor / condition.parcelas)}`}` : "Vazio = sem preço nesta condição."
                            return (
                                <Field
                                    key={condition.chave}
                                    label={`${condition.rotulo}${parcelado ? ` · ${condition.valorInformado === "parcela" ? "valor da parcela" : "valor total"}` : ""}`}
                                    id={`price-${condition.chave}`}
                                    error={(errors.valores as Record<string, { message?: string }> | undefined)?.[condition.chave]?.message}
                                    hint={hint}
                                >
                                    <Controller
                                        control={form.control}
                                        name={`valores.${condition.chave}`}
                                        render={({ field }) =>
                                            isBase ? (
                                                <MoneyInput id={`price-${condition.chave}`} value={field.value ?? 0} onChange={field.onChange} onBlur={field.onBlur} />
                                            ) : (
                                                <MoneyInput id={`price-${condition.chave}`} allowEmpty value={field.value ?? null} onChange={field.onChange} onBlur={field.onBlur} placeholder="Sem preço" />
                                            )
                                        }
                                    />
                                </Field>
                            )
                        })}
                    </div>
                </div>
            </form>
        </Modal>
    )
}
