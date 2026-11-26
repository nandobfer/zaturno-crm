import type { Metadata } from "next"
import { getAuthEntry } from "@/lib/auth/server"
import { isSignupAvailable } from "@/features/auth/services/signup-settings"
import { LandingPage } from "@/features/landing/components/LandingPage"
import { getPublicLandingContent } from "@/features/landing/services/landing-service"
import { publicPageMetadata } from "@/features/landing/services/landing-metadata"
import { getPublicPlans } from "@/features/plans/services/plans-service"
import { getPublicSubscribeState } from "@/features/billing/services/public-subscribe-state"

export const dynamic = "force-dynamic"

/** Título e descrição nos buscadores vêm da versão vigente da integração "Landing Page" (ZC-14); canônico e Open Graph (ZC-58). */
export async function generateMetadata(): Promise<Metadata> {
    const { seo } = await getPublicLandingContent()
    return publicPageMetadata({ title: seo.titulo, description: seo.descricao, path: "/" })
}

/**
 * Página de apresentação pública (ZC-9). Lê no servidor só o que decide os botões (há sessão? o cadastro está aberto?),
 * os planos ativos, o conteúdo vigente da integração "Landing Page" (ZC-14) e se o botão de assinar aparece (ZC-23). Quem já usa o sistema entra pelo
 * "Acessar meus CRMs", que leva ao início do app (`/inicio`).
 */
export default async function Home() {
    const [entry, signupOpen, plans, content, subscribe] = await Promise.all([
        getAuthEntry(),
        isSignupAvailable(),
        getPublicPlans(),
        getPublicLandingContent(),
        getPublicSubscribeState(),
    ])
    return <LandingPage signedIn={entry.status !== "signed-out"} signupOpen={signupOpen} plans={plans} subscribe={subscribe} content={content} />
}
