import { buildCompanyContext, type AuthContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { listUserCompanies } from "@/features/users/services/me-service"
import type { MeCompany } from "@/features/users/types"

/** Empresa do seletor de `/assinar` (ZC-23, §6.3): com o motivo quando a pessoa não pode assinar nela. */
export interface SubscribableCompany {
    company: MeCompany
    podeAssinar: boolean
}

/**
 * Empresas do usuário com a permissão de assinar em cada uma (`company_plan.manage` dentro da empresa, inclusive pela
 * concessão a quem a criou no autocadastro, D24) — a mesma regra das rotas, pelo `buildCompanyContext`.
 */
export async function listSubscribableCompanies(auth: AuthContext): Promise<SubscribableCompany[]> {
    const companies = await listUserCompanies(auth)
    if (companies.length === 0) return []
    await dbConnect()
    const rows = await Company.find({ _id: { $in: companies.map((company) => company.id) } })
        .select("slug nome cores logo criadaPor")
        .lean<{ _id: unknown; slug: string; nome: string; cores?: { primaria?: string }; logo?: { key?: string } | null; criadaPor?: string | null }[]>()
    const byId = new Map(rows.map((row) => [String(row._id), row]))
    return companies.map((company) => {
        const row = byId.get(company.id)
        const ctx = row
            ? buildCompanyContext(auth, {
                  id: company.id,
                  slug: row.slug,
                  nome: row.nome,
                  cores: { primaria: row.cores?.primaria ?? "#0B57C4" },
                  logoKey: row.logo?.key ?? null,
                  criadaPor: row.criadaPor ?? null,
              })
            : null
        return { company, podeAssinar: Boolean(ctx?.auth.can("company_plan.manage")) }
    })
}
