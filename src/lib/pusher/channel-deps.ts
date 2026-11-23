import { Types } from "mongoose"
import { buildCompanyContext, type AuthContext, type CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import type { ChannelAuthDeps } from "./channel-auth"
import { canAccessConversation } from "@/features/conversations/services/conversation-access"

async function companyContextById(auth: AuthContext, companyId: string): Promise<CompanyContext | null> {
    if (!Types.ObjectId.isValid(companyId)) return null
    await dbConnect()
    const company = await Company.findOne({ _id: companyId, ativa: true }).lean()
    if (!company) return null
    return buildCompanyContext(auth, {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "#0B57C4", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
        criadaPor: company.criadaPor ?? null,
    })
}

/** Dependências reais (Mongo) da autorização de canais. */
export const pusherChannelDeps: ChannelAuthDeps = {
    companyContextById,
    canAccessConversation,
}
