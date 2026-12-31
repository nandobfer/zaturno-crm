import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { siteUpdateSchema } from "@/features/marketing/sites/schemas"
import { getSite } from "@/features/marketing/sites/services/site-query"
import { updateSite } from "@/features/marketing/sites/services/site-service"

/** GET /api/{slug}/marketing/sites/{siteId} — cadastro e diagnóstico (ZC-94). */
export const GET = withCompanyRoute<{ siteId: string }>(async ({ ctx, params }) => ok(await getSite(ctx, params.siteId)), { anyPermission: ["marketing.view", "marketing.configure"] })

/** PATCH — edita, ativa ou pausa, sobre a versão lida. */
export const PATCH = withCompanyRoute<{ siteId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, siteUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateSite(ctx, params.siteId, body.data))
    },
    { permission: "marketing.configure" },
)
