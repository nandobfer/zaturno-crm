import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignUpForm } from "@/features/auth/components/SignUpForm"
import { SignUpUnavailable } from "@/features/auth/components/SignUpUnavailable"
import { isSignupAvailable } from "@/features/auth/services/signup-settings"
import { currentLegalVersion } from "@/lib/auth/terms"

export const metadata: Metadata = {
    title: "Criar conta",
    robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

/**
 * Autocadastro: aberto só com perfil padrão válido na integração Autenticação e termos publicados na integração Termos e
 * privacidade (ZC-9). O formulário aceita a versão vigente (o servidor confere de novo ao criar a conta).
 */
export default async function SignUpPage() {
    if (!(await isSignupAvailable())) return <AuthLayout><SignUpUnavailable /></AuthLayout>
    return <AuthLayout><SignUpForm versaoTermos={await currentLegalVersion({ fresh: true })} /></AuthLayout>
}
