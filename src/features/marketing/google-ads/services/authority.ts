import { Types } from "mongoose"
import { Company } from "@/lib/db/models/Company"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { User } from "@/lib/db/models/User"
import { DomainError } from "@/lib/auth/company-route"
import { buildCompanyContext, type CompanyContext } from "@/lib/auth/context"
import { authContextOf } from "@/lib/auth/profile-context"
import { assertMarketing } from "../../services/access"
import { visiblePipeline } from "./delivery-visibility"

/** Enviar conversões de todos os leads exige alcançar todas as filiais e carteiras (ZC-98). */
export async function hasFullSendScope(ctx: CompanyContext): Promise<boolean> {
    if (!ctx.can("marketing.manage_sends")) return false
    const scope = await ctx.scope("marketing.manage_sends")
    if (!scope.allowed) return false
    const { filial, carteira } = scope.dimensions
    return (!filial || filial.kind === "global") && (!carteira || carteira.kind === "global")
}

export async function assertFullSendScope(ctx: CompanyContext): Promise<void> {
    assertMarketing(ctx, "marketing.manage_sends")
    if (!(await hasFullSendScope(ctx))) throw new DomainError(403, "Gerir os envios desta empresa exige acesso a todas as filiais e carteiras", "MARKETING_SCOPE")
}

/** Contexto de uma pessoa fora da requisição. Relê perfil, cargos e vínculos: vale a permissão de agora. */
async function contextOf(companyId: string, userId: string | null | undefined): Promise<CompanyContext | null> {
    if (!userId || !Types.ObjectId.isValid(userId)) return null
    const [profile, company] = await Promise.all([User.findById(userId).lean(), Company.findOne({ _id: companyId, ativa: true }).lean()])
    if (!profile || profile.ativo === false || !company) return null
    const auth = await authContextOf(profile as Parameters<typeof authContextOf>[0], profile.authId ?? String(profile._id))
    return buildCompanyContext(auth, {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
        criadaPor: company.criadaPor ?? null,
    })
}

/** Quem ativou o envio ainda pode ativá-lo? */
export async function keepsAuthority(companyId: string, userId: string | null): Promise<boolean> {
    const ctx = await contextOf(companyId, userId)
    return Boolean(ctx && (await hasFullSendScope(ctx)))
}

/** Quem pediu a validação ainda gere envios e alcança este lead e o compromisso dele? */
export async function keepsRequester({ _id, companyId, google }: Pick<IMarketingConversionDelivery, "_id" | "companyId" | "google">): Promise<boolean> {
    const ctx = await contextOf(String(companyId), google?.solicitadoPor)
    if (!ctx?.can("marketing.manage_sends") || !ctx.can("funnel.view")) return false
    return (await MarketingConversionDelivery.aggregate(await visiblePipeline(ctx, { _id }, true))).length > 0
}
