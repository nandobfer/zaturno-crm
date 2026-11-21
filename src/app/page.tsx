import type { Metadata } from "next"
import { getAuthEntry } from "@/lib/auth/server"
import { isSignupAvailable } from "@/features/auth/services/signup-settings"
import { LANDING_METADATA } from "@/features/landing/content"
import { LandingPage } from "@/features/landing/components/LandingPage"
import { getPublicPlans } from "@/features/plans/services/plans-service"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: { absolute: LANDING_METADATA.title },
    description: LANDING_METADATA.description,
    robots: { index: true, follow: true },
}

/**
 * Página de apresentação pública (ZC-9). Lê no servidor só o que decide os botões (há sessão? o cadastro está aberto?)
 * e os planos ativos. Quem já usa o sistema entra pelo "Acessar meus CRMs", que leva ao início do app (`/inicio`).
 */
export default async function Home() {
    const [entry, signupOpen, plans] = await Promise.all([getAuthEntry(), isSignupAvailable(), getPublicPlans()])
    return <LandingPage signedIn={entry.status !== "signed-out"} signupOpen={signupOpen} plans={plans} />
}
