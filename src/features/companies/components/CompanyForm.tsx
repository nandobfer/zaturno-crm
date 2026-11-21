"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { Checkbox } from "@/components/zaturno/checkbox"
import { TextField } from "@/components/zaturno/text-field"
import { companyDataSchema, type CompanyDataInput } from "../schemas"
import type { CompanyDto } from "../types"

interface CompanyFormProps {
    company: CompanyDto | null
    readOnly: boolean
    saving: boolean
    /** Resolve `true` quando salvou: o formulário volta a "sem alterações" com os valores salvos. */
    onSubmit: (input: CompanyDataInput) => Promise<boolean>
}

function defaults(company: CompanyDto | null): CompanyDataInput {
    return {
        nome: company?.nome ?? "",
        slug: company?.slug ?? "",
        ativa: company?.ativa ?? true,
    }
}

/**
 * Aba Dados da empresa (react-hook-form + o MESMO schema Zod da API, validação em tempo real). Cor, logo e o resto
 * da identidade ficam na aba Tema (#189); empresa nova nasce com a identidade padrão.
 */
export function CompanyForm({ company, readOnly, saving, onSubmit }: CompanyFormProps) {
    const form = useForm<CompanyDataInput>({ resolver: zodResolver(companyDataSchema), defaultValues: defaults(company), mode: "onChange" })
    const { register, watch, setValue, formState } = form
    const values = watch()
    const errors = formState.errors

    // Salvou: os valores salvos viram o novo ponto de partida ("Salvar" e "Desfazer" voltam a desabilitar).
    const submit = form.handleSubmit(async (input) => {
        if (await onSubmit(input)) form.reset(input)
    })

    return (
        <form onSubmit={submit} className="grid gap-6" noValidate>
            <fieldset disabled={readOnly || saving} className="grid gap-4 sm:grid-cols-2">
                <TextField id="nome" label="Nome" className="sm:col-span-2" error={errors.nome?.message} {...register("nome")} />
                <div className="flex flex-col gap-050 sm:col-span-2">
                    <TextField id="slug" label="Identificador na URL" prefix="/" error={errors.slug?.message} {...register("slug")} />
                    {company && values.slug !== company.slug && (
                        <p className="text-body-small text-warning">Links antigos com /{company.slug} deixarão de funcionar.</p>
                    )}
                </div>
                <Checkbox
                    className="sm:col-span-2"
                    label="Empresa ativa"
                    helperText="Inativa, o endereço responde como página não encontrada."
                    checked={values.ativa}
                    onCheckedChange={(checked) => setValue("ativa", checked === true, { shouldDirty: true })}
                />
            </fieldset>

            {!readOnly && (
                <div className="flex justify-end gap-2">
                    <Button disabled={!formState.isDirty || saving} onClick={() => form.reset(defaults(company))}>
                        Desfazer
                    </Button>
                    <Button type="submit" appearance="primary" isLoading={saving} disabled={!formState.isDirty}>
                        Salvar
                    </Button>
                </div>
            )}
        </form>
    )
}
