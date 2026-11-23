import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { billingDataSchema } from "@/features/billing/schemas"
import { getBillingData, saveBillingData } from "@/features/billing/services/billing-data"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/plan/billing — dados de cobrança da empresa (ZC-23). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getBillingData(ctx.companyId)), { permission: "company_plan.view" })

/** PUT /api/{slug}/plan/billing — grava os dados de cobrança (e atualiza o cliente no gateway). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, billingDataSchema)
        if (!body.ok) return body.response
        return ok(await saveBillingData(ctx.companyId, body.data, ctx.auth))
    },
    { permission: "company_plan.manage" },
)
