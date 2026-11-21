"use client"

import Link from "next/link"
import { Controller, type UseFormReturn } from "react-hook-form"
import { Checkbox } from "@/components/zaturno/checkbox"
import { TextField } from "@/components/zaturno/text-field"
import { PRIVACY_PATH, TERMS_PATH } from "@/features/legal/constants"
import type { SignUpWithCompanyInput } from "../schemas"
import { AUTH_FIELD } from "./auth-styles"

const legalLink = "font-medium text-brand hover:underline"

/** Aba Usuário do autocadastro: Nome, E-mail, Senha, Confirmar senha e o aceite dos termos (ZC-9). */
export function SignUpUserFields({ form }: { form: UseFormReturn<SignUpWithCompanyInput> }) {
    const { errors } = form.formState
    return (
        <>
            <TextField id="sign-up-nome" label="Nome" size="lg" className={AUTH_FIELD} required autoComplete="name" placeholder="Seu nome completo" error={errors.nome?.message} {...form.register("nome")} />
            <TextField id="sign-up-email" label="E-mail" size="lg" className={AUTH_FIELD} required type="email" autoComplete="email" placeholder="seu@email.com" error={errors.email?.message} {...form.register("email")} />
            <TextField
                id="sign-up-senha"
                label="Senha"
                size="lg"
                className={AUTH_FIELD}
                required
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo de 8 caracteres"
                error={errors.senha?.message}
                {...form.register("senha", { deps: ["confirmarSenha"] })}
            />
            <TextField
                id="sign-up-confirmar-senha"
                label="Confirmar senha"
                size="lg"
                className={AUTH_FIELD}
                required
                type="password"
                autoComplete="new-password"
                error={errors.confirmarSenha?.message}
                {...form.register("confirmarSenha")}
            />
            <Controller
                control={form.control}
                name="aceiteTermos"
                render={({ field }) => (
                    <Checkbox
                        id="sign-up-aceite-termos"
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        onBlur={field.onBlur}
                        error={errors.aceiteTermos?.message}
                        label={
                            <span className="text-subtle">
                                Li e aceito os{" "}
                                <Link href={TERMS_PATH} target="_blank" className={legalLink}>
                                    termos de uso
                                </Link>{" "}
                                e a{" "}
                                <Link href={PRIVACY_PATH} target="_blank" className={legalLink}>
                                    política de privacidade
                                </Link>
                                .
                            </span>
                        }
                    />
                )}
            />
        </>
    )
}
