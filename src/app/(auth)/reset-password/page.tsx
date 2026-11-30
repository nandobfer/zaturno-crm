import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { ResetPasswordScreen } from "@/features/auth/components/PasswordResetScreens"
import { getPasswordResetSettings } from "@/features/auth/services/password-reset-service"

export const metadata: Metadata = {
    title: "Nova senha",
    robots: { index: false, follow: false },
    // O token está no endereço: nenhum link de saída o leva no Referer.
    referrer: "no-referrer",
}

export const dynamic = "force-dynamic"

type SearchParams = Promise<Record<string, string | string[] | undefined>>

/** Página do link do e-mail (ZC-78): pública; confere o link e define a nova senha pelo módulo Autenticação. */
export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
    const [params, settings] = await Promise.all([searchParams, getPasswordResetSettings()])
    const raw = params.token
    const token = (Array.isArray(raw) ? raw[0] : raw)?.trim() || null
    return (
        <AuthLayout>
            <ResetPasswordScreen settings={settings} token={token} />
        </AuthLayout>
    )
}
