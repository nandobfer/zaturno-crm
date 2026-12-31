import { WILDCARD, toRoleLike } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { buildCompanyContext, buildSubjectAuthContext, type CompanyContext } from "./context"

/**
 * Contexto de empresa para processos do sistema (SOMENTE servidor): sem escopo de filial ou carteira e com a autoria do
 * ator na auditoria. Reaproveita os serviços que exigem `CompanyContext`, nunca numa rota HTTP. Empresa inativa → `null`.
 */
export async function systemCompanyContext(companyId: string, actor: { id: string; nome: string }): Promise<CompanyContext | null> {
    await dbConnect()
    const company = await Company.findOne({ _id: companyId, ativa: true }).lean()
    if (!company) return null
    const auth = buildSubjectAuthContext({
        id: actor.id,
        authId: actor.id,
        nome: actor.nome,
        roles: [toRoleLike({ id: actor.id, slug: actor.id, nome: actor.nome, posicao: 0, permissoes: [WILDCARD] })],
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
