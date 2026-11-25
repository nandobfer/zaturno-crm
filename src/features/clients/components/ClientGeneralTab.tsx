"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Controller } from "react-hook-form"
import { TextField } from "@/components/zaturno/text-field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { OptionTabs, type OptionTabsOption } from "@/components/crm/option-tabs"
import type { TipoPessoa } from "../schemas"
import { maskDocument } from "../utils/document"
import { ClientAddressFields } from "./ClientAddressFields"
import type { ClientFormApi } from "./client-form-types"

const TIPO_OPTIONS: readonly OptionTabsOption<TipoPessoa>[] = [
    { value: "pf", label: "Pessoa física" },
    { value: "pj", label: "Pessoa jurídica" },
]

const fieldsMotion = {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -6 },
    transition: { duration: 0.18, ease: "easeOut" },
} as const

interface ClientGeneralTabProps {
    form: ClientFormApi
    /**
     * Tipo e documento travados: cliente que já tem documento (mudam só com ajuda do administrador). Cliente cadastrado
     * sem documento pode trocar o tipo e receber o documento na edição (ZC-43).
     */
    lockIdentity?: boolean
    /** Cliente de uma fonte de dados (nome da fonte, ex.: "API de entrada"): nome, fantasia, cidade, UF, e-mail e endereço vêm da sincronização. */
    lockSource?: string
}

/**
 * Aba "Geral": tipo de pessoa e identificação.
 * Pessoa física → CPF (opcional), Nome completo, Cidade e UF. Pessoa jurídica → CNPJ (opcional), Razão social
 * ou Nome fantasia (ao menos um), Cidade e UF. Os dois: e-mail e endereço opcionais.
 */
export function ClientGeneralTab({ form, lockIdentity = false, lockSource }: ClientGeneralTabProps) {
    const lockErp = Boolean(lockSource)
    const { register, control, formState, watch, setValue } = form
    const errors = formState.errors
    const tipo = watch("tipoPessoa")
    const isPf = tipo === "pf"

    const changeTipo = (next: TipoPessoa) => {
        if (next === tipo) return
        setValue("tipoPessoa", next, { shouldDirty: true })
        // O documento de um tipo nunca vale para o outro.
        setValue("documento", "", { shouldDirty: true })
        // Pessoa física não tem fantasia: o valor escondido não pode travar o envio (ex.: emoji, #138).
        if (next === "pf") setValue("nomeFantasia", null, { shouldDirty: true })
        form.clearErrors(["documento", "razaoSocial", "nomeFantasia"])
    }

    return (
        <div className="space-y-5">
            {lockErp && (
                <p className="rounded-md border border-default bg-neutral px-3 py-2 text-xs text-subtle">
                    Cliente do {lockSource}: nome, cidade, UF, e-mail, endereço e filial são atualizados pela sincronização diária.
                </p>
            )}
            <div className="space-y-1.5">
                <span id="client-tipo-label" className="text-heading-xsmall text-default">
                    Tipo de pessoa
                </span>
                <OptionTabs aria-labelledby="client-tipo-label" options={TIPO_OPTIONS} value={tipo} onChange={changeTipo} disabled={lockIdentity} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
                <motion.div key={tipo} {...fieldsMotion} className={FORM_GRID}>
                    <Controller
                        control={control}
                        name="documento"
                        render={({ field }) => (
                            <TextField
                                id="client-documento"
                                label={isPf ? "CPF" : "CNPJ"}
                                helperText={lockIdentity ? undefined : "Opcional"}
                                error={errors.documento?.message}
                                inputMode="numeric"
                                autoComplete="off"
                                placeholder={isPf ? "000.000.000-00" : "00.000.000/0000-00"}
                                disabled={lockIdentity}
                                name={field.name}
                                ref={field.ref}
                                value={maskDocument(field.value ?? "", isPf ? "cpf" : "cnpj")}
                                onBlur={field.onBlur}
                                onChange={(event) => field.onChange(maskDocument(event.target.value, isPf ? "cpf" : "cnpj"))}
                            />
                        )}
                    />
                    {/* A regra de nome envolve os dois campos (PJ): mudar um revalida o outro. */}
                    <TextField
                        id="client-razao"
                        label={isPf ? "Nome completo" : "Razão social"}
                        error={errors.razaoSocial?.message}
                        autoComplete="off"
                        disabled={lockErp}
                        {...register("razaoSocial", { deps: isPf ? [] : ["nomeFantasia"] })}
                    />
                    {!isPf && (
                        <TextField
                            id="client-fantasia"
                            label="Nome fantasia"
                            error={errors.nomeFantasia?.message}
                            autoComplete="off"
                            disabled={lockErp}
                            {...register("nomeFantasia", { setValueAs: (value: string | null) => value || null, deps: ["razaoSocial"] })}
                        />
                    )}
                </motion.div>
            </AnimatePresence>

            <ClientAddressFields form={form} locked={lockErp} />
        </div>
    )
}
