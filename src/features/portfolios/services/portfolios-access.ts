import { DomainError } from "@/lib/auth/company-route"
import { buildCompanyContext, buildSubjectAuthContext, type CompanyContext } from "@/lib/auth/context"
import { loadViewAsTarget } from "@/lib/auth/view-as"
import type { PermissionKey } from "@/lib/permissions/catalog"
import { listCompanyMembers } from "@/features/users/services/company-members"
import { eligibleSellerScope, scopeCoversBranch, type SellerScope } from "@/features/conversations/services/seller-eligibility"

/**
 * Acesso da tela Carteiras (issue #88): o escopo de FILIAL de `portfolios.view` (gerente: as filiais
 * dele; Diretoria: a empresa toda). A carteira não restringe a tela (o grupo só declara `filial`).
 */

export const portfoliosForbidden = (message = "Você não tem permissão para esta ação na tela Carteiras") => new DomainError(403, message, "PORTFOLIOS_FORBIDDEN")

export function assertCan(ctx: CompanyContext, key: PermissionKey, message?: string): void {
    if (!ctx.can(key)) throw portfoliosForbidden(message)
}

/** Filiais de quem gere: `"global"` = empresa toda; senão a lista (vazia = nada). */
export async function managerBranches(ctx: CompanyContext): Promise<"global" | string[]> {
    const scope = await ctx.scope("portfolios.view")
    if (!scope.allowed) return []
    const filial = scope.dimensions.filial
    if (!filial || filial.kind === "global") return "global"
    return filial.values.map(String)
}

/** Filtro Mongo dos clientes da tela (empresa + filiais de quem gere). */
export async function portfoliosClientScope(ctx: CompanyContext): Promise<Record<string, unknown>> {
    return ctx.scopedFilter("portfolios.view", { filial: "filialId" })
}

export const branchInScope = (branches: "global" | string[], filialId: string | null) => (branches === "global" ? true : filialId !== null && branches.includes(filialId))

/** O escopo do vendedor cruza as filiais de quem gere? */
export function sellerInManagerScope(seller: SellerScope, branches: "global" | string[]): boolean {
    if (seller === null) return false
    if (branches === "global") return true
    if (seller === "global") return branches.length > 0
    return seller.some((id) => branches.includes(id))
}

export interface PortfolioSeller {
    id: string
    nome: string
    /** Filiais em que pode receber clientes (`"global"` = todas). */
    filiais: "global" | string[]
}

/**
 * Vendedores das filiais de quem gere: elegíveis para receber clientes (perfil ativo, acesso à empresa,
 * "Assumir conversas" e a filial no escopo do Atendimento — a mesma regra da regra da carteira).
 */
export async function listPortfolioSellers(ctx: CompanyContext): Promise<PortfolioSeller[]> {
    const branches = await managerBranches(ctx)
    const members = await listCompanyMembers(ctx.companyId)
    const scopes = await Promise.all(members.map((member) => eligibleSellerScope(ctx.companyId, member.id)))
    return members
        .flatMap((member, index) => {
            const scope = scopes[index]!
            return sellerInManagerScope(scope, branches) ? [{ id: member.id, nome: member.nome, filiais: scope === "global" ? ("global" as const) : (scope ?? []) }] : []
        })
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

export { eligibleSellerScope, scopeCoversBranch }

/**
 * Quem decide nas filiais (`portfolios.requests.decide` + filial no escopo de `portfolios.view`),
 * para os avisos de devolução e de pedidos. `filialId` nulo = só quem tem a empresa toda.
 */
export async function branchManagers(companyId: string, filialId: string | null, key: PermissionKey = "portfolios.view"): Promise<string[]> {
    const members = await listCompanyMembers(companyId)
    const result: string[] = []
    for (const member of members) {
        const target = await loadViewAsTarget(member.id)
        if (!target?.ativo) continue
        const auth = buildSubjectAuthContext({ id: target.id, nome: target.nome, roles: target.roles, links: target.extra ?? [] })
        if (!auth.can(key)) continue
        const ctx = buildCompanyContext(auth, { id: companyId, slug: "", nome: "", cores: { primaria: "" }, logoKey: null, entrada: false })
        if (!ctx) continue
        if (branchInScope(await managerBranches(ctx), filialId)) result.push(member.id)
    }
    return result
}
