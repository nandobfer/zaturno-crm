import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { publicBaseOf } from "@/features/billing/server/request-origin"
import { siteCreateSchema } from "@/features/marketing/sites/schemas"
import { listSites } from "@/features/marketing/sites/services/site-query"
import { createSite } from "@/features/marketing/sites/services/site-service"

/** GET /api/{slug}/marketing/sites — sites, formulários e diagnóstico (ZC-94). */
export const GET = withCompanyRoute(async ({ req, ctx }) => ok(await listSites(ctx, publicBaseOf(req))), { anyPermission: ["marketing.view", "marketing.configure"] })

/** POST — cadastra o site, sem receber (auditado; exige todas as filiais). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, siteCreateSchema)
        if (!body.ok) return body.response
        return created(await createSite(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
