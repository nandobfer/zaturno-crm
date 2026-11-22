import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { OWN_BRANCHES_READ_KEYS } from "@/features/companies/constants"
import { branchInputSchema } from "@/features/companies/schemas"
import { createBranch, listBranches } from "@/features/companies/services/branch-service"

/**
 * Filiais (ativas e inativas) da empresa da rota, para o cadastro (aba Filiais de Cadastros › Empresa). A lista de
 * filiais ATIVAS para filtros e formulários continua em `/api/{slug}/branches`. Criar filial ativa respeita o
 * limite do plano (409 `PLAN_LIMIT_REACHED`).
 */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listBranches(String(ctx.companyId))), { anyPermission: OWN_BRANCHES_READ_KEYS })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, branchInputSchema)
        if (!body.ok) return body.response
        return created(await createBranch(String(ctx.companyId), body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.branches.edit" },
)
