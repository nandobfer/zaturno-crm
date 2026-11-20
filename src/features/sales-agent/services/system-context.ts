import { WILDCARD } from "@nandobfer/perfix"
import { toRoleLike } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { buildCompanyContext, buildSubjectAuthContext, type CompanyContext } from "@/lib/auth/context"
import { SALES_AGENT_ACTOR } from "../constants"

/**
 * Contexto de empresa do Agente Vendedor (SOMENTE servidor): o agente age como sistema — sem
 * escopo de filial/carteira e com autoria "agente-vendedor" na auditoria. Usado para reaproveitar
 * os serviços que exigem `CompanyContext` (cotação, painéis da fonte), nunca numa rota HTTP.
 */
export async function agentCompanyContext(companyId: string): Promise<CompanyContext | null> {
    await dbConnect()
    const company = await Company.findOne({ _id: companyId, ativa: true }).lean()
    if (!company) return null
    const auth = buildSubjectAuthContext({
        id: SALES_AGENT_ACTOR,
        authId: SALES_AGENT_ACTOR,
        nome: "Agente Vendedor",
        roles: [toRoleLike({ id: SALES_AGENT_ACTOR, slug: SALES_AGENT_ACTOR, nome: "Agente Vendedor", posicao: 0, permissoes: [WILDCARD] })],
        links: [{ companyId: String(company._id) }],
    })
    return buildCompanyContext(auth, {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "#0B57C4", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
        entrada: company.entrada === true,
    })
}

/** Autoria do agente nos registros que guardam `userId` como ObjectId (lead, pílulas): nenhum usuário. */
export const isAgentActor = (userId: string) => userId === SALES_AGENT_ACTOR
