import { notFound, redirect } from "next/navigation"
import { getCompanyContext } from "@/lib/auth/server"
import { AccessDenied } from "@/features/layout/components/AccessDenied"
import { companyHomeHref } from "@/features/layout/utils/company-home"

/**
 * Raiz da empresa: vai para a primeira tela que o perfil acessa (o Dashboard quando permitido).
 * Sem nenhuma, mostra o aviso aqui mesmo, sem redirecionar, para não haver loop (#225).
 */
export default async function CompanyIndex({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    const ctx = await getCompanyContext(slug)
    if (!ctx) notFound()
    const href = companyHomeHref(ctx.company.slug, (keys) => ctx.auth.canAny(keys))
    if (href) redirect(href)
    return <AccessDenied homeHref={null} />
}
