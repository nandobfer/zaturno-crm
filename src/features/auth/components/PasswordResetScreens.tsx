"use client"

import Link from "next/link"
import { ShieldOff } from "lucide-react"
import { AcceptInviteForm, ForgotPasswordForm, ResetPasswordForm } from "@nandobfer/integracoes/auth/react"
import type { InvitePublicSettings, PasswordResetPublicSettings } from "@nandobfer/integracoes/auth"
import { api } from "@/lib/api"
import { AuthCard } from "./AuthCard"
import { PASSWORD_RESET_SLOTS } from "./password-reset-slots"

/**
 * Telas públicas do "Esqueci minha senha" (ZC-78): os formulários do módulo Autenticação com as peças do DS Zaturno e o
 * axios do projeto. Indisponível (desligado, e-mail e senha desligado ou SMTP sem host), só o aviso e a volta. A
 * página do convite por e-mail (ZC-82) usa as mesmas peças.
 */

export const PASSWORD_RESET_UNAVAILABLE_TEXT = "A recuperação de senha não está disponível. Peça a um administrador para redefinir a sua senha."
export const INVITE_UNAVAILABLE_TEXT = "O convite por e-mail não está disponível. Peça a quem administra o acesso um novo convite ou uma senha inicial."

export function PasswordResetUnavailable({ title, text = PASSWORD_RESET_UNAVAILABLE_TEXT }: { title: string; text?: string }) {
    return (
        <AuthCard testId="password-reset-unavailable">
            <div className="flex flex-col items-start gap-4">
                <span className="flex size-12 items-center justify-center rounded-xl bg-brand-subtlest text-brand">
                    <ShieldOff className="size-6" aria-hidden />
                </span>
                <div className="space-y-2">
                    <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-default">{title}</h1>
                    <p className="text-body-large text-subtle">{text}</p>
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

export function AcceptInviteScreen({ settings, token }: { settings: InvitePublicSettings; token: string | null }) {
    if (!settings.acceptable) return <PasswordResetUnavailable title={settings.texts.formTitle} text={INVITE_UNAVAILABLE_TEXT} />
    return <AcceptInviteForm token={token} texts={settings.texts} passwordMinLength={settings.passwordMinLength} api={api} slots={PASSWORD_RESET_SLOTS} signInHref="/sign-in" />
}

export function ResetPasswordScreen({ settings, token }: { settings: PasswordResetPublicSettings; token: string | null }) {
    if (!settings.available) return <PasswordResetUnavailable title={settings.texts.formTitle} />
    return <ResetPasswordForm token={token} texts={settings.texts} passwordMinLength={settings.passwordMinLength} api={api} slots={PASSWORD_RESET_SLOTS} signInHref="/sign-in" forgotHref="/forgot-password" />
}
