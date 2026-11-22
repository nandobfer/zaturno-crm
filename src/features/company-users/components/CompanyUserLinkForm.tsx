"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { companyUserLinkUpdateSchema, type CompanyUserLinkUpdate } from "../schemas"
import type { CompanyUserOptionsDto } from "../types"
import { CompanyLinkEditor } from "./CompanyLinkEditor"

interface CompanyUserLinkFormProps {
    initial: CompanyUserLinkUpdate
    options: CompanyUserOptionsDto | undefined
    isLoading?: boolean
    submitLabel: string
    saving?: boolean
    onCancel: () => void
    /** Resolve `true` quando gravou. */
    onSubmit: (input: CompanyUserLinkUpdate) => Promise<boolean>
}

/** Formulário do vínculo (perfis, regionais e filiais desta empresa) com o MESMO schema da API. */
export function CompanyUserLinkForm({ initial, options, isLoading, submitLabel, saving, onCancel, onSubmit }: CompanyUserLinkFormProps) {
    const form = useForm<CompanyUserLinkUpdate>({ resolver: zodResolver(companyUserLinkUpdateSchema), defaultValues: initial, mode: "onChange" })
    const value = form.watch()
    const submit = form.handleSubmit(async (input) => void (await onSubmit(input)))

    return (
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
            <CompanyLinkEditor
                value={value}
                options={options}
                isLoading={isLoading}
                cargosError={form.formState.errors.cargos?.message}
                onChange={(next) => {
                    form.setValue("cargos", next.cargos, { shouldDirty: true, shouldValidate: true })
                    form.setValue("filiais", next.filiais, { shouldDirty: true })
                    form.setValue("regionais", next.regionais, { shouldDirty: true })
                }}
            />
            <div className="flex justify-end gap-2">
                <Button onClick={onCancel} disabled={saving}>
                    Cancelar
                </Button>
                <Button type="submit" appearance="primary" isLoading={saving}>
                    {submitLabel}
                </Button>
            </div>
        </form>
    )
}
