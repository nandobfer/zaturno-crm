import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { ForgotPasswordScreen } from "@/features/auth/components/PasswordResetScreens"
import { getPasswordResetSettings } from "@/features/auth/services/password-reset-service"

export const metadata: Metadata = {
    title: "Esqueci minha senha",
    robots: { index: false, follow: false },
}

export const dynamic = "force-dynamic"

/**
 * "Esqueci minha senha" (ZC-78): pública (abre com ou sem sessão). O fluxo e os textos vêm do módulo Autenticação da
 * central; indisponível, mostra só o aviso.
 */
export default async function ForgotPasswordPage() {
    const settings = await getPasswordResetSettings()
    return (
        <AuthLayout>
            <ForgotPasswordScreen settings={settings} />
        </AuthLayout>
    )
}
