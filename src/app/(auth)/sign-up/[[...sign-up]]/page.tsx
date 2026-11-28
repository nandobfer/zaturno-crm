import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { SignUpForm } from "@/features/auth/components/SignUpForm"
import { SignUpUnavailable } from "@/features/auth/components/SignUpUnavailable"
import { isPasswordSignupAvailable } from "@/features/auth/services/signup-settings"
import { currentLegalVersion } from "@/lib/auth/terms"

export const metadata: Metadata = {
    title: "Criar conta",
    robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

/**
 * Autocadastro: aberto só com o método "E-mail e senha" ligado na integração Autenticação, perfil padrão válido na
 * integração Perfix e termos publicados na integração Termos e privacidade (ZC-9). O formulário aceita a versão vigente (o servidor confere de novo ao criar a conta). O `callbackUrl`
 * (ex.: `/assinar`, ZC-23) leva a pessoa de volta depois de entrar.
 */
export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
    const raw = (await searchParams).callbackUrl
    const callbackUrl = typeof raw === "string" ? raw : null
    if (!(await isPasswordSignupAvailable())) return <AuthLayout><SignUpUnavailable /></AuthLayout>
    return <AuthLayout><SignUpForm versaoTermos={await currentLegalVersion({ fresh: true })} callbackUrl={callbackUrl} /></AuthLayout>
}
