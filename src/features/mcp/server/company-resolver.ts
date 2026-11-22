import type { AuthContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { accessibleCompaniesFilter } from "@/features/users/services/me-service"
import { McpToolError } from "../tools/define"

export interface McpCompanyOption {
    id: string
    slug: string
    nome: string
}

/** Empresas ativas que o dono do token acessa (as vinculadas ou, sem restrição de `empresa`, todas). */
export async function listTokenCompanies(auth: AuthContext): Promise<McpCompanyOption[]> {
    const filter = accessibleCompaniesFilter(auth)
    if (!filter) return []
    await dbConnect()
    const rows = await Company.find(filter).select("_id slug nome").sort({ nome: 1 }).lean()
    return rows.map((row) => ({ id: String(row._id), slug: row.slug, nome: row.nome }))
}

/**
 * Empresa da ferramenta. Com `empresa` (slug), devolve o slug como veio: a rota repete a resolução e responde a
 * 404 genérica fora do acesso. Sem ele, a última empresa acessada (se ainda acessível), senão a única
 * acessível; com várias e nenhuma escolhida, pede o slug listando as disponíveis.
 */
export async function resolveToolCompanySlug(auth: AuthContext, empresa: string | undefined): Promise<string> {
    const informed = empresa?.trim().toLowerCase()
    if (informed) return informed
    const companies = await listTokenCompanies(auth)
    if (companies.length === 0) throw new McpToolError("Você não tem acesso a nenhuma empresa ativa.", "NO_COMPANY", 404)
    const last = auth.user?.ultimaEmpresaId ? companies.find((company) => company.id === auth.user.ultimaEmpresaId) : undefined
    if (last) return last.slug
    if (companies.length === 1) return companies[0]!.slug
    const options = companies.map((company) => `${company.slug} (${company.nome})`).join(", ")
    throw new McpToolError(`Informe a empresa pelo parâmetro "empresa" (slug). Empresas disponíveis: ${options}.`, "COMPANY_REQUIRED", 400)
}
