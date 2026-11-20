"use client"

import { useEffect } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { toast } from "sonner"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs } from "@/components/crm/option-tabs"
import { apiErrorCode, apiErrorMessage } from "@/lib/api"
import { Field } from "@/components/crm/field"
import { brl } from "@/features/offers/components/shared/PriceTag"
import { PAYMENT_CONDITION_LIMITS, type PaymentConditionValueMode } from "../../constants"
import { paymentConditionInputSchema, type PaymentConditionData, type PaymentConditionInput } from "../../payment-condition-schemas"
import type { PaymentConditionDto } from "../../types"
import { useCreatePaymentCondition, useUpdatePaymentCondition } from "../../hooks/usePaymentConditions"

const FORM_ID = "payment-condition-form"
const EMPTY: PaymentConditionInput = { rotulo: "", parcelas: 2, valorInformado: "parcela" }
const MODE_OPTIONS = [
    { value: "parcela", label: "Valor da parcela" },
    { value: "total", label: "Valor total" },
] as const

/** Exemplo com R$ 273,00 por parcela, para a pessoa ver o que a planilha e a tela vão pedir. */
function example(parcelas: number, mode: PaymentConditionValueMode): string {
    if (!Number.isInteger(parcelas) || parcelas < 2) return "Preço único (à vista, 28 dias…)."
    const parcela = 273
    return mode === "parcela" ? `Informe a parcela: ${parcelas}x de ${brl(parcela)} = ${brl(parcela * parcelas)} no total.` : `Informe o total: ${brl(parcela * parcelas)} em ${parcelas}x (${brl(parcela)} por parcela).`
}

interface PaymentConditionFormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** Condição em edição; ausente = nova. Na edição só o nome muda. */
    condition?: PaymentConditionDto
}

/** Criar e editar uma condição de pagamento (mesmo schema da API). Parcelas e valor informado travam depois de criada. */
export function PaymentConditionFormDialog({ open, onOpenChange, condition }: PaymentConditionFormDialogProps) {
    const isEdit = condition !== undefined
    const create = useCreatePaymentCondition()
    const update = useUpdatePaymentCondition()
    const form = useForm<PaymentConditionInput, unknown, PaymentConditionData>({ resolver: zodResolver(paymentConditionInputSchema), defaultValues: EMPTY, mode: "onChange" })
    const { errors, isDirty } = form.formState
    const [parcelas, mode] = useWatch({ control: form.control, name: ["parcelas", "valorInformado"] })
    const isPending = create.isPending || update.isPending

    useEffect(() => {
        if (open) form.reset(condition ? { rotulo: condition.rotulo, parcelas: condition.parcelas, valorInformado: condition.valorInformado } : EMPTY)
    }, [open, condition, form])

    const submit = form.handleSubmit(async (data) => {
        try {
            if (condition) {
                await update.mutateAsync({ id: condition.id, input: { rotulo: data.rotulo } })
                toast.success(`Condição "${data.rotulo}" atualizada.`)
            } else {
                await create.mutateAsync(data)
            }
            onOpenChange(false)
        } catch (error) {
            const code = apiErrorCode(error)
            if (code === "PAYMENT_CONDITION_LABEL_TAKEN" || code === "PAYMENT_CONDITION_KEY_TAKEN") form.setError("rotulo", { message: apiErrorMessage(error) })
            else toast.error(apiErrorMessage(error, "Não foi possível salvar a condição."))
        }
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            icon={isEdit ? "pencil" : "plus"}
            title={isEdit ? "Editar condição" : "Nova condição de pagamento"}
            description="Cada condição vira uma coluna de preço no produto e na planilha de preços."
            className="max-w-lg"
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)} disabled={isPending}>
                        Cancelar
                    </Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={isPending} disabled={!isPending && isEdit && !isDirty}>
                        {isEdit ? "Salvar alterações" : "Criar condição"}
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} noValidate>
                <div className="space-y-4 py-2">
                    <div className={FORM_GRID}>
                        <TextField
                            id="pc-rotulo"
                            label="Nome"
                            error={errors.rotulo?.message}
                            helperText="É o cabeçalho da coluna na planilha de preços (ex.: 6X)."
                            {...form.register("rotulo")}
                            placeholder="Ex.: 6X"
                            maxLength={PAYMENT_CONDITION_LIMITS.rotulo}
                        />
                        <TextField
                            id="pc-parcelas"
                            label="Parcelas"
                            error={errors.parcelas?.message}
                            helperText={isEdit ? "As parcelas não mudam depois de criada." : undefined}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={PAYMENT_CONDITION_LIMITS.parcelas}
                            {...form.register("parcelas", { valueAsNumber: true })}
                            disabled={isEdit}
                        />
                    </div>

                    <AnimatePresence initial={false}>
                        {Number(parcelas) > 1 && (
                            <motion.div key="modo" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                                <Field label="O preço informado é" id="pc-modo" hint={isEdit ? "Não muda depois de criada: os preços gravados dependem disso." : undefined}>
                                    <Controller
                                        control={form.control}
                                        name="valorInformado"
                                        render={({ field }) => <OptionTabs id="pc-modo" options={MODE_OPTIONS} value={field.value ?? "parcela"} onChange={field.onChange} disabled={isEdit} aria-label="O preço informado é" className="w-full" />}
                                    />
                                </Field>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{example(Number(parcelas), mode ?? "parcela")}</p>
                </div>
            </form>
        </Modal>
    )
}
