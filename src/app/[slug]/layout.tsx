import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { getCompanyContext } from "@/lib/auth/server"
import { isTermsAcceptancePending } from "@/lib/auth/terms"
import { TermsAcceptanceScreen } from "@/features/legal/components/TermsAcceptanceScreen"
import { isCompanySetupPending } from "@/lib/auth/company-setup"
import { CompanySetupScreen } from "@/features/companies/components/onboarding/CompanySetupScreen"
import { COMPANY_BRAND_ATTRIBUTE, companyThemeCss, companyThemeStyle } from "@/lib/companies/theme"
import { getCompanyLogoUrl } from "@/lib/companies/logo"
import { isReservedSlug } from "@/lib/companies/reserved-slugs"
import { CompanyShell } from "@/features/layout/components/CompanyShell"
import { touchLastCompany } from "@/features/users/services/me-service"

/**
 * Área da empresa. Slug inexistente, empresa inativa ou usuário sem vínculo → a MESMA 404
 * genérica. O tema (cores/logo) vem do cadastro da empresa, nunca hardcoded.
 */
export default async function CompanyLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
    const { slug } = await params
    if (isReservedSlug(slug)) notFound()
    const ctx = await getCompanyContext(slug)
    if (!ctx) notFound()
    // Aceite dos termos vigentes pendente (ZC-9): depois da 404 genérica, só aceitar ou sair.
    if (await isTermsAcceptancePending(ctx.auth)) return <TermsAcceptanceScreen />
    // Primeiro login com Google sem empresa (ZC-11): só criar a empresa ou sair.
    if (isCompanySetupPending(ctx.auth)) return <CompanySetupScreen />

    const [logoUrl] = await Promise.all([getCompanyLogoUrl(ctx.company.logoKey), touchLastCompany(ctx.auth, ctx.companyId)])

    return (
        // `data-menu`: fundo do menu lateral escolhido no cadastro, para quem usa o tema Padrão (#189, crm.css).
        <div data-brand={COMPANY_BRAND_ATTRIBUTE} data-menu={ctx.company.menu ?? "marca"} style={companyThemeStyle(ctx.company.cores)}>
            {/* Marca também no <html>, para diálogos/popovers/toasts renderizados no <body>. */}
            <style data-company-theme="">{companyThemeCss(ctx.company.cores)}</style>
            <CompanyShell slug={ctx.company.slug} companyName={ctx.company.nome} logoUrl={logoUrl} icone={ctx.company.icone}>
                {children}
            </CompanyShell>
        </div>
    )
}
