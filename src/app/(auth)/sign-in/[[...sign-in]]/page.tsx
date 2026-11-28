import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignInForm } from "@/features/auth/components/SignInForm"
import { getSignInMethods } from "@/features/auth/services/auth-integration"
import { isPasswordSignupAvailable } from "@/features/auth/services/signup-settings"
import { signInErrorMessage } from "@/features/auth/sign-in-errors"

export const metadata: Metadata = {
    title: "Entrar",
    robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null

/**
 * Entrada com e-mail e senha (Auth.js). "Entrar com Google" só com a integração Autenticação
 * configurada; "Criar conta" só com perfil padrão válido. Quem já tem sessão é levado a `/inicio` pelo middleware.
 */
export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
    const params = await searchParams
    const [methods, signupEnabled] = await Promise.all([getSignInMethods(), isPasswordSignupAvailable()])
    return (
        <AuthLayout>
            <SignInForm
                googleEnabled={methods.google}
                passwordEnabled={methods.emailPassword}
                signupEnabled={signupEnabled}
                callbackUrl={first(params.callbackUrl)}
                initialError={signInErrorMessage(first(params.error))}
            />
        </AuthLayout>
    )
}
