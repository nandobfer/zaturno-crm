"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { useSaveBillingData } from "../hooks/useBilling"
import { billingDataSchema, type BillingData, type BillingDataInput } from "../schemas"
import type { BillingDataDto } from "../types"
import { formatCellphone, formatCnpj } from "../utils/cnpj"

interface BillingDataDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    initial: BillingDataDto | null
    /** Depois de salvar (ex.: continuar para o checkout). */
    onSaved?: () => void
    description?: string
}

const FORM_ID = "billing-data-form"
const empty: BillingDataInput = { razaoSocial: "", cnpj: "", email: "", celular: "" }

/**
 * "Dados de cobrança" (ZC-23, §6.5): razão social, CNPJ (validado), e-mail de cobrança (recebe o código do portal) e
 * celular. O mesmo schema da API, com validação em tempo real.
 */
export function BillingDataDialog({ open, onOpenChange, initial, onSaved, description }: BillingDataDialogProps) {
    const save = useSaveBillingData()
    const form = useForm<BillingDataInput, unknown, BillingData>({ resolver: zodResolver(billingDataSchema), defaultValues: empty, mode: "onChange" })
    const { register, formState, reset } = form
    // Máscara aplicada no próprio evento, antes do react-hook-form ler o valor (o schema guarda só os dígitos).
    const masked = (name: "cnpj" | "celular", format: (value: string) => string) => {
        const field = register(name)
        return {
            ...field,
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                event.target.value = format(event.target.value)
                return field.onChange(event)
            },
        }
    }

    useEffect(() => {
        if (open) reset(initial ? { ...initial } : empty)
    }, [open, initial, reset])

    const submit = form.handleSubmit(async (data) => {
        await save.mutateAsync(data)
        onOpenChange(false)
        onSaved?.()
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title="Dados de cobrança"
            description={description ?? "A empresa é a cliente da assinatura. O e-mail recebe o código de acesso ao portal de pagamento."}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={save.isPending} disabled={!formState.isValid}>
                        Salvar
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} className={`${FORM_GRID} pb-200`} noValidate>
                <TextField id="billing-razao" label="Razão social" isRequired className="sm:col-span-2" error={formState.errors.razaoSocial?.message} {...register("razaoSocial")} />
                <TextField
                    id="billing-cnpj"
                    label="CNPJ"
                    isRequired
                    inputMode="numeric"
                    error={formState.errors.cnpj?.message}
                    {...masked("cnpj", formatCnpj)}
                />
                <TextField
                    id="billing-celular"
                    label="Celular"
                    isRequired
                    inputMode="tel"
                    error={formState.errors.celular?.message}
                    {...masked("celular", formatCellphone)}
                />
                <TextField id="billing-email" label="E-mail de cobrança" type="email" isRequired className="sm:col-span-2" error={formState.errors.email?.message} {...register("email")} />
            </form>
        </Modal>
    )
}
