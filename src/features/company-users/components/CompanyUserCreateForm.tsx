"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { AnimatePresence, motion } from "framer-motion"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { Field } from "@/components/crm/field"
import { FORM_GRID } from "@/components/crm/form-grid"
import { PhoneInput } from "@/components/crm/phone-input"
import { useErrorFocus } from "@/hooks/useErrorFocus"
import { AccessModeField, INVITE_CHECK_FAILED } from "@/features/users/components/AccessModeField"
import { companyUserCreateSchema, type CompanyUserCreateInput, type CompanyUserCreateValues } from "../schemas"
import type { CompanyUserOptionsDto } from "../types"
import { CompanyLinkEditor } from "./CompanyLinkEditor"

interface CompanyUserCreateFormProps {
    email: string
    options: CompanyUserOptionsDto | undefined
    isLoading?: boolean
    /** Falha ao carregar as opções: o convite não pôde ser conferido (a escolha cai em senha, com o motivo). */
    optionsError?: boolean
    saving?: boolean
    onChangeEmail: () => void
    onCancel: () => void
    onSubmit: (input: CompanyUserCreateInput) => Promise<boolean>
}

const PASSWORD_HINT =
    "A pessoa entra com este e-mail e a senha inicial (ou com o Google, se estiver configurado) e acessa só esta empresa, com os perfis escolhidos abaixo. Entregue a senha à pessoa: ela não é enviada por e-mail."

/**
 * Cadastro de quem ainda não tem conta (ZC-17): o e-mail vem do passo anterior, preenchido e travado ("Trocar
 * e-mail" volta para a busca). A conta nasce vinculada a esta empresa, com os perfis e filiais escolhidos aqui. O
 * acesso (ZC-82) é o convite por e-mail (padrão, quando disponível) ou a senha inicial.
 */
export function CompanyUserCreateForm({ email, options, isLoading, optionsError = false, saving, onChangeEmail, onCancel, onSubmit }: CompanyUserCreateFormProps) {
    const form = useForm<CompanyUserCreateValues, unknown, CompanyUserCreateInput>({
        resolver: zodResolver(companyUserCreateSchema),
        defaultValues: { nome: "", email, telefone: "", acesso: "convite", senha: "", confirmarSenha: "", cargos: [], filiais: [], regionais: [] },
        mode: "onChange",
    })
    const { register, formState } = form
    const errors = formState.errors
    const acesso = form.watch("acesso") ?? "senha"
    const link = { cargos: form.watch("cargos"), filiais: form.watch("filiais"), regionais: form.watch("regionais") }
    const { ref, focusError } = useErrorFocus()
    const submit = form.handleSubmit(
        async (input) => void (await onSubmit(input.acesso === "convite" ? { ...input, senha: "", confirmarSenha: "" } : input)),
        () => focusError(),
    )

    return (
        <form ref={ref} onSubmit={submit} className="flex flex-col gap-6" noValidate>
            <section className="space-y-4">
                <h3 className="text-sm font-semibold">Dados da pessoa</h3>
                <div className={FORM_GRID}>
                    <TextField id="company-user-nome" label="Nome" required placeholder="Nome completo" error={errors.nome?.message} {...register("nome")} />
                    <div className="space-y-1">
                        <TextField id="company-user-email" label="E-mail" required type="email" disabled {...register("email")} />
                        <Button appearance="subtle" onClick={onChangeEmail}>
                            Trocar e-mail
                        </Button>
                    </div>
                    <Field id="company-user-telefone" label="Celular (WhatsApp)" required error={errors.telefone?.message} hint="Usado no WhatsApp">
                        <PhoneInput id="company-user-telefone" placeholder="(44) 99999-0000" aria-required="true" {...register("telefone")} />
                    </Field>
                </div>
                <AccessModeField
                    id="company-user-acesso"
                    value={acesso}
                    onChange={(next) => form.setValue("acesso", next, { shouldDirty: true, shouldValidate: formState.submitCount > 0 })}
                    availability={optionsError ? INVITE_CHECK_FAILED : options?.convite}
                    passwordHint={PASSWORD_HINT}
                />
                <AnimatePresence initial={false}>
                    {acesso === "senha" && (
                        <motion.div key="senha" className={FORM_GRID} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
                            <TextField
                                id="company-user-senha"
                                label="Senha inicial"
                                required
                                type="password"
                                autoComplete="new-password"
                                placeholder="Mínimo de 8 caracteres"
                                error={errors.senha?.message}
                                {...register("senha", { deps: ["confirmarSenha"] })}
                            />
                            <TextField
                                id="company-user-confirmar-senha"
                                label="Confirmar senha"
                                required
                                type="password"
                                autoComplete="new-password"
                                placeholder="Repita a senha inicial"
                                error={errors.confirmarSenha?.message}
                                {...register("confirmarSenha")}
                            />
                        </motion.div>
                    )}
                </AnimatePresence>
            </section>
            <CompanyLinkEditor
                value={link}
                options={options}
                isLoading={isLoading}
                cargosError={errors.cargos?.message}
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
                    Cadastrar
                </Button>
            </div>
        </form>
    )
}
