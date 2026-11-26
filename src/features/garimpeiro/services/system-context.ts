import { WILDCARD, toRoleLike } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { buildCompanyContext, buildSubjectAuthContext, type CompanyContext } from "@/lib/auth/context"
import { GARIMPEIRO_ACTOR, GARIMPEIRO_NAME } from "../constants"

/**
 * Contexto de empresa do Agente Garimpeiro (SOMENTE servidor, ZC-50): o agente age como sistema — sem escopo de filial
 * ou carteira e com autoria "agente-garimpeiro" na auditoria. Reaproveita os serviços que exigem `CompanyContext`
 * (cadastro do cliente, memórias da ficha), nunca numa rota HTTP. Empresa inativa → `null`.
 */
export async function garimpeiroCompanyContext(companyId: string): Promise<CompanyContext | null> {
    await dbConnect()
    const company = await Company.findOne({ _id: companyId, ativa: true }).lean()
    if (!company) return null
    const auth = buildSubjectAuthContext({
        id: GARIMPEIRO_ACTOR,
        authId: GARIMPEIRO_ACTOR,
        nome: GARIMPEIRO_NAME,
        roles: [toRoleLike({ id: GARIMPEIRO_ACTOR, slug: GARIMPEIRO_ACTOR, nome: GARIMPEIRO_NAME, posicao: 0, permissoes: [WILDCARD] })],
        links: [{ companyId: String(company._id) }],
    })
    return buildCompanyContext(auth, {
        id: String(company._id),
        slug: company.slug,
        nome: company.nome,
        cores: { primaria: company.cores?.primaria ?? "#0B57C4", secundaria: company.cores?.secundaria ?? null },
        logoKey: company.logo?.key ?? null,
    })
}
