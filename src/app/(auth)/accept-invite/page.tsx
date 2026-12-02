import type { Metadata } from "next"
import { AuthLayout } from "@/features/auth/components/AuthLayout"
import { AcceptInviteScreen } from "@/features/auth/components/PasswordResetScreens"
import { getInviteSettings } from "@/features/auth/services/password-reset-service"

export const metadata: Metadata = {
    title: "Definir senha",
    robots: { index: false, follow: false },
    // O token está no endereço: nenhum link de saída o leva no Referer.
    referrer: "no-referrer",
}

export const dynamic = "force-dynamic"

type SearchParams = Promise<Record<string, string | string[] | undefined>>

/** Página do link do convite por e-mail (ZC-82): pública; confere o link e define a senha pelo módulo Autenticação. */
export default async function AcceptInvitePage({ searchParams }: { searchParams: SearchParams }) {
    const [params, settings] = await Promise.all([searchParams, getInviteSettings()])
    const raw = params.token
    const token = (Array.isArray(raw) ? raw[0] : raw)?.trim() || null
    return (
        <AuthLayout>
            <AcceptInviteScreen settings={settings} token={token} />
        </AuthLayout>
    )
}
