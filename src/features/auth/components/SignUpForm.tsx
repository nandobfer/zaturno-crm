"use client"

import Link from "next/link"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { apiErrorMessage } from "@/lib/api"
import { signUpSchema, type SignUpInput } from "../schemas"
import { useRegisterAccount } from "../hooks/useRegisterAccount"
import { signIn } from "next-auth/react"
import { credentialsResultMessage } from "../sign-in-errors"
import { navigateTo } from "../navigate"
import { AuthCard } from "./AuthCard"
import { AuthFormError } from "./AuthFormError"

const empty: SignUpInput = { nome: "", email: "", senha: "", confirmarSenha: "" }

/**
 * Autocadastro: Nome, E-mail, Senha e Confirmar senha (o celular fica para o "Meu perfil"). Cria a conta
 * com o perfil padrão e já entra; se a entrada falhar, leva à tela de entrada.
 */
export function SignUpForm() {
    const form = useForm<SignUpInput>({ resolver: zodResolver(signUpSchema), defaultValues: empty, mode: "onChange" })
    const register = useRegisterAccount()
    const [error, setError] = useState<string | null>(null)
    const [entering, setEntering] = useState(false)
    const { errors } = form.formState

    const submit = form.handleSubmit(async (values) => {
        setError(null)
        try {
            await register.mutateAsync(values)
        } catch (err) {
            setError(apiErrorMessage(err, "Não foi possível criar sua conta."))
            return
        }
        setEntering(true)
        const result = await signIn("credentials", { email: values.email, senha: values.senha, redirect: false, redirectTo: "/" }).catch(() => null)
        navigateTo(credentialsResultMessage(result) ? "/sign-in" : "/")
    })

    const busy = register.isPending || entering
    return (
        <AuthCard testId="sign-up-form">
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate aria-label="Criar conta">
                <TextField id="sign-up-nome" label="Nome" required autoComplete="name" placeholder="Seu nome completo" error={errors.nome?.message} {...form.register("nome")} />
                <TextField id="sign-up-email" label="E-mail" required type="email" autoComplete="email" placeholder="seu@email.com" error={errors.email?.message} {...form.register("email")} />
                <TextField
                    id="sign-up-senha"
                    label="Senha"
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
                    required
                    type="password"
                    autoComplete="new-password"
                    error={errors.confirmarSenha?.message}
                    {...form.register("confirmarSenha")}
                />
                <AuthFormError message={error} />
                <Button type="submit" appearance="primary" fullWidth isLoading={busy}>
                    Criar conta
                </Button>
                <p className="text-center text-sm text-subtle">
                    Já tem conta?{" "}
                    <Link href="/sign-in" className="font-medium text-brand hover:underline">
                        Entrar
                    </Link>
                </p>
            </form>
        </AuthCard>
    )
}
