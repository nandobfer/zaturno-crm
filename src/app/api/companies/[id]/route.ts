import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { companyUpdateSchema } from "@/features/companies/schemas"
import { getCompany, updateCompany } from "@/features/companies/services/company-service"

export const GET = withAuthRoute<{ id: string }>(async ({ params }) => ok(await getCompany(params.id)), {
    permission: "companies.view",
})

export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, companyUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCompany(params.id, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.edit" },
)
