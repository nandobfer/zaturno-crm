"use client"

import { useRef, useState } from "react"
import { Controller } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"
import { Select } from "@/components/zaturno/select"
import { FORM_GRID } from "@/components/crm/form-grid"
import { apiErrorMessage } from "@/lib/api"
import { UF_LIST } from "@/features/companies/schemas"
import { useCepLookup } from "../hooks/useCepLookup"
import type { ClientFormApi } from "./client-form-types"

/** Máscara progressiva do CEP (00000-000). */
const UF_OPTIONS = UF_LIST.map((uf) => ({ value: uf, label: uf }))

export function maskCep(value: string): string {
    const digits = value.replace(/\D/g, "").slice(0, 8)
    return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits
}

/**
 * E-mail e endereço do cliente, opcionais. Digitado o CEP completo, o sistema busca e preenche
 * logradouro, bairro, cidade e UF, e leva o cursor ao logradouro para o número (que vai junto). Cliente de uma fonte de dados: somente leitura, vêm da sincronização.
 */
export function ClientAddressFields({ form, locked = false }: { form: ClientFormApi; locked?: boolean }) {
    const { register, control, formState, setValue, setFocus } = form
    const errors = formState.errors
    const cep = useCepLookup()
    // Respostas fora de ordem (o usuário trocou o CEP no meio da busca) são descartadas.
    const latest = useRef("")
    // Falha da busca fica fora dos erros do formulário: a validação do campo (onChange) os reescreve.
    const [lookupError, setLookupError] = useState<string | null>(null)

    const fillFromCep = async (digits: string) => {
        latest.current = digits
        try {
            const address = await cep.lookup(digits)
            if (latest.current !== digits) return
            const options = { shouldDirty: true, shouldValidate: true }
            if (address.logradouro) setValue("endereco.logradouro", address.logradouro, options)
            if (address.bairro) setValue("endereco.bairro", address.bairro, options)
            if (address.cidade) setValue("cidade", address.cidade, options)
            if ((UF_LIST as readonly string[]).includes(address.uf)) setValue("uf", address.uf as (typeof UF_LIST)[number], options)
            setFocus("endereco.logradouro")
        } catch (error) {
            if (latest.current === digits) setLookupError(apiErrorMessage(error, "Não foi possível consultar o CEP agora. Preencha o endereço manualmente."))
        }
    }

    return (
        <div className="space-y-4">
            <TextField id="client-email" label="E-mail (opcional)" error={errors.email?.message} type="email" inputMode="email" autoComplete="off" placeholder="contato@empresa.com.br" disabled={locked} {...register("email")} />
            <div className="space-y-3">
                <span className="text-xs font-semibold text-subtle">Endereço (opcional)</span>
                <Controller
                    control={control}
                    name="endereco.cep"
                    render={({ field }) => (
                        <TextField
                            id="client-cep"
                            label="CEP"
                            error={errors.endereco?.cep?.message ?? lookupError ?? undefined}
                            isLoading={cep.isLoading}
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="00000-000 — preenche o endereço"
                            disabled={locked}
                            name={field.name}
                            ref={field.ref}
                            value={maskCep(field.value ?? "")}
                            onBlur={field.onBlur}
                            onChange={(event) => {
                                const masked = maskCep(event.target.value)
                                field.onChange(masked)
                                setLookupError(null)
                                const digits = masked.replace(/\D/g, "")
                                if (digits.length === 8) void fillFromCep(digits)
                                else latest.current = ""
                            }}
                        />
                    )}
                />
                {cep.isLoading && (
                    <span role="status" className="sr-only">
                        Buscando o CEP
                    </span>
                )}
                <TextField id="client-logradouro" label="Logradouro e número" error={errors.endereco?.logradouro?.message} autoComplete="off" placeholder="Rua, avenida ou rodovia, número" disabled={locked} {...register("endereco.logradouro")} />
                <div className={FORM_GRID}>
                    <TextField id="client-complemento" label="Complemento" error={errors.endereco?.complemento?.message} autoComplete="off" disabled={locked} {...register("endereco.complemento")} />
                    <TextField id="client-bairro" label="Bairro" error={errors.endereco?.bairro?.message} autoComplete="off" disabled={locked} {...register("endereco.bairro")} />
                </div>
                <div className="grid grid-cols-[1fr_96px] gap-3">
                    <TextField id="client-cidade" label="Cidade" error={errors.cidade?.message} disabled={locked} {...register("cidade")} />
                    <Controller
                        control={control}
                        name="uf"
                        render={({ field }) => (
                            <Select id="client-uf" label="UF" placeholder="UF" options={UF_OPTIONS} value={field.value || ""} onValueChange={field.onChange} disabled={locked} error={errors.uf?.message} />
                        )}
                    />
                </div>
            </div>
        </div>
    )
}
