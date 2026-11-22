import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { companyPlanUpdateSchema } from "@/features/company-plan/schemas"
import { getCompanyPlanAdmin, setCompanyPlan } from "@/features/company-plan/services/company-plan-service"
import { assertCompanyExists } from "@/features/company-plan/services/company-plan-admin"

/** GET /api/companies/{id}/plan — plano da empresa na administração da plataforma (ZC-12). */
export const GET = withAuthRoute<{ id: string }>(
    async ({ params }) => {
        await assertCompanyExists(params.id)
        return ok(await getCompanyPlanAdmin(params.id))
    },
    { permission: "companies.view" },
)

/** PATCH /api/companies/{id}/plan — escolhe o plano (ou "Plano padrão") e a cobrança; reinicia o ciclo. Auditado. */
export const PATCH = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        await assertCompanyExists(params.id)
        const body = await parseBody(req, companyPlanUpdateSchema)
        if (!body.ok) return body.response
        return ok(await setCompanyPlan(params.id, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "companies.plan" },
)
