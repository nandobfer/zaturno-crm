"use client"

import Link from "next/link"
import { ShieldOff } from "lucide-react"
import { ForgotPasswordForm, ResetPasswordForm } from "@nandobfer/integracoes/auth/react"
import type { PasswordResetPublicSettings } from "@nandobfer/integracoes/auth"
import { api } from "@/lib/api"
import { AuthCard } from "./AuthCard"
import { PASSWORD_RESET_SLOTS } from "./password-reset-slots"

/**
 * Telas públicas do "Esqueci minha senha" (ZC-78): os formulários do módulo Autenticação com as peças do DS Zaturno e o
 * axios do projeto. Indisponível (desligado, e-mail e senha desligado ou SMTP sem host), só o aviso e a volta.
 */

export const PASSWORD_RESET_UNAVAILABLE_TEXT = "A recuperação de senha não está disponível. Peça a um administrador para redefinir a sua senha."

export function PasswordResetUnavailable({ title }: { title: string }) {
    return (
        <AuthCard testId="password-reset-unavailable">
            <div className="flex flex-col items-start gap-4">
                <span className="flex size-12 items-center justify-center rounded-xl bg-brand-subtlest text-brand">
                    <ShieldOff className="size-6" aria-hidden />
                </span>
                <div className="space-y-2">
                    <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-default">{title}</h1>
                    <p className="text-body-large text-subtle">{PASSWORD_RESET_UNAVAILABLE_TEXT}</p>
                </div>
                <Link href="/sign-in" className="text-sm font-medium text-brand hover:underline focus-visible:underline focus-visible:outline-none">
                    Voltar para a entrada
                </Link>
            </div>
        </AuthCard>
    )
}

export function ForgotPasswordScreen({ settings }: { settings: PasswordResetPublicSettings }) {
    if (!settings.available) return <PasswordResetUnavailable title={settings.texts.requestTitle} />
    return <ForgotPasswordForm texts={settings.texts} api={api} slots={PASSWORD_RESET_SLOTS} signInHref="/sign-in" />
}

export function ResetPasswordScreen({ settings, token }: { settings: PasswordResetPublicSettings; token: string | null }) {
    if (!settings.available) return <PasswordResetUnavailable title={settings.texts.formTitle} />
    return <ResetPasswordForm token={token} texts={settings.texts} passwordMinLength={settings.passwordMinLength} api={api} slots={PASSWORD_RESET_SLOTS} signInHref="/sign-in" forgotHref="/forgot-password" />
}
