"use client"

import Link from "next/link"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Button } from "@/components/zaturno/button"
import { TextField } from "@/components/zaturno/text-field"
import { SIGN_IN_EMPTY_MESSAGE, signInSchema, type SignInInput } from "../schemas"
import { useSignIn } from "../hooks/useSignIn"
import { AuthCard } from "./AuthCard"
import { AuthFormError } from "./AuthFormError"
import { GoogleSignInButton } from "./GoogleSignInButton"

export interface SignInFormProps {
    /** "Entrar com Google" aparece (integração Autenticação com Client ID e secret). */
    googleEnabled: boolean
    /** "Criar conta" aparece (há perfil padrão válido para novos usuários). */
    signupEnabled: boolean
    callbackUrl: string | null
    /** Erro vindo de `?error=` (ex.: Google recusado). */
    initialError: string | null
}

/**
 * Formulário de entrada: E-mail, Senha e "Entrar"; "Entrar com Google" e "Criar conta" quando
 * disponíveis. Sem título próprio (a marca fica no `AuthLayout`). Erros nunca revelam se o e-mail existe.
 */
export function SignInForm({ googleEnabled, signupEnabled, callbackUrl, initialError }: SignInFormProps) {
    const form = useForm<SignInInput>({ resolver: zodResolver(signInSchema), defaultValues: { email: "", senha: "" }, reValidateMode: "onChange" })
    const { error, pending, withCredentials, withGoogle } = useSignIn(callbackUrl, initialError)
    const { errors } = form.formState
    const emptyError = errors.email || errors.senha ? SIGN_IN_EMPTY_MESSAGE : null

    const submit = form.handleSubmit(async (values) => {
        await withCredentials(values)
    })

    return (
        <AuthCard testId="sign-in-form">
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate aria-label="Entrar">
                <TextField id="sign-in-email" label="E-mail" type="email" autoComplete="email" placeholder="seu@email.com" aria-invalid={Boolean(errors.email) || undefined} {...form.register("email")} />
                <TextField id="sign-in-senha" label="Senha" type="password" autoComplete="current-password" aria-invalid={Boolean(errors.senha) || undefined} {...form.register("senha")} />
                <AuthFormError message={emptyError ?? error} />
                <Button type="submit" appearance="primary" fullWidth isLoading={pending === "credentials"} disabled={pending !== null}>
                    Entrar
                </Button>
                {googleEnabled && <GoogleSignInButton onClick={() => void withGoogle()} isLoading={pending === "google"} disabled={pending !== null} />}
                {signupEnabled && (
                    <p className="text-center text-sm text-subtle">
                        Ainda não tem conta?{" "}
                        <Link href="/sign-up" className="font-medium text-brand hover:underline">
                            Criar conta
                        </Link>
                    </p>
                )}
            </form>
        </AuthCard>
    )
}
