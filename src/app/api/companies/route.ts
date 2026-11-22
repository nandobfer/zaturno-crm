import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { companyInputSchema } from "@/features/companies/schemas"
import { createCompany, listCompanies } from "@/features/companies/services/company-service"

/**
 * GET /api/companies — todas as empresas (administração global). O cadastro em lote também lê,
 * para vincular empresas às pessoas cadastradas (`users.invite_batch`). O selo do plano (ZC-12) só vai para quem tem
 * `companies.view`.
 */
export const GET = withAuthRoute(
    async ({ auth }) => {
        const companies = await listCompanies()
        return ok(auth.can("companies.view") ? companies : companies.map((company) => ({ ...company, plano: null })))
    },
    { anyPermission: ["companies.view", "users.invite_batch"] },
)

/** POST /api/companies — cria empresa. */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, companyInputSchema)
        if (!body.ok) return body.response
        return created(await createCompany(body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.edit" },
)
