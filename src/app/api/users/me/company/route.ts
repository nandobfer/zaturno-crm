import { created } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { ownCompanySchema } from "@/features/companies/schemas"
import { completeCompanySetup } from "@/features/companies/services/company-setup"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/users/me/company — "Crie sua empresa" (ZC-11): a conta criada no primeiro login com Google cria a própria
 * empresa e fica vinculada a ela. Com sessão e sem `companies.edit`; só atende com a empresa pendente
 * (`allowPendingCompany`) e com os termos aceitos. 201 `{ companyId, slug }`; 400 dados inválidos; 409 `SLUG_TAKEN`
 * ou `COMPANY_SETUP_DONE` (a conta já tem empresa).
 */
export const POST = withAuthRoute(
    async ({ req, auth }) => {
        const body = await parseBody(req, ownCompanySchema)
        if (!body.ok) return body.response
        return created(await completeCompanySetup(auth, body.data))
    },
    { allowPendingCompany: true },
)
