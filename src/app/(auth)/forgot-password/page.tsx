import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { ForgotPasswordInDevelopment } from "@/features/auth/components/ForgotPasswordInDevelopment"

export const metadata: Metadata = {
    title: "Esqueci minha senha",
    robots: { index: false, follow: false },
}

/** "Esqueci minha senha": pública (abre com ou sem sessão) e em desenvolvimento. */
export default function ForgotPasswordPage() {
    return (
        <AuthLayout>
            <ForgotPasswordInDevelopment />
        </AuthLayout>
    )
}
