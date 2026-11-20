"use client"

import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { Modal } from "@/components/zaturno/modal"
import { TextField } from "@/components/zaturno/text-field"
import { regionInputSchema, type RegionData, type RegionInput } from "../schemas"
import type { RegionDto } from "../types"

interface RegionFormDialogProps {
    open: boolean
    region: RegionDto | null
    saving: boolean
    onOpenChange: (open: boolean) => void
    onSubmit: (input: RegionInput) => Promise<unknown>
}

const FORM_ID = "region-form"

const empty: RegionInput = { codigo: "", nome: "", ativa: true }

export function RegionFormDialog({ open, region, saving, onOpenChange, onSubmit }: RegionFormDialogProps) {
    const form = useForm<RegionInput, unknown, RegionData>({ resolver: zodResolver(regionInputSchema), defaultValues: empty, mode: "onChange" })
    const { register, formState, reset, watch, setValue } = form

    useEffect(() => {
        if (open) reset(region ? { codigo: region.codigo, nome: region.nome, ativa: region.ativa } : empty)
    }, [open, region, reset])

    const submit = form.handleSubmit(async (data) => {
        await onSubmit(data)
        onOpenChange(false)
    })

    return (
        <Modal
            open={open}
            onOpenChange={onOpenChange}
            title={region ? "Editar regional" : "Nova regional"}
            footer={
                <>
                    <Button onClick={() => onOpenChange(false)}>Cancelar</Button>
                    {/* O rodapé do Modal fica fora do <form>: o envio liga pelo atributo form. */}
                    <Button type="submit" form={FORM_ID} appearance="primary" isLoading={saving} disabled={!formState.isValid}>
                        Salvar
                    </Button>
                </>
            }
        >
            <form id={FORM_ID} onSubmit={submit} className="grid gap-4 pb-2 sm:grid-cols-3" noValidate>
                <TextField id="region-codigo" label="Código" inputClassName="uppercase" error={formState.errors.codigo?.message} {...register("codigo")} />
                <TextField id="region-nome" label="Nome" className="sm:col-span-2" error={formState.errors.nome?.message} {...register("nome")} />
                <Checkbox
                    label="Regional ativa"
                    helperText="Inativa, deixa de dar acesso a quem está vinculado por ela."
                    className="sm:col-span-3"
                    checked={watch("ativa")}
                    onCheckedChange={(checked) => setValue("ativa", checked === true, { shouldDirty: true })}
                />
            </form>
        </Modal>
    )
}
