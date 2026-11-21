import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignUpForm } from "@/features/auth/components/SignUpForm"
import { SignUpUnavailable } from "@/features/auth/components/SignUpUnavailable"
import { isSignupAvailable } from "@/features/auth/services/signup-settings"

export const metadata: Metadata = {
    title: "Criar conta",
    robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

/** Autocadastro: aberto só com perfil padrão válido na integração Autenticação. */
export default async function SignUpPage() {
    return <AuthLayout>{(await isSignupAvailable()) ? <SignUpForm /> : <SignUpUnavailable />}</AuthLayout>
}
