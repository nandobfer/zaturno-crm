import { created, ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { campaignInputSchema, campaignListQuerySchema } from "@/features/campaigns/schemas"
import { createCampaign, listCampaigns } from "@/features/campaigns/services/campaign-service"

/** GET /api/{slug}/campaigns — lista (filtro de período). POST — novo rascunho. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = campaignListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["status"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listCampaigns(ctx, parsed.data))
    },
    { anyPermission: ["campaigns.view", "funnel.view", "dashboard.campaigns"] },
)

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, campaignInputSchema)
        if (!body.ok) return body.response
        return created(await createCampaign(ctx, body.data))
    },
    { permission: "campaigns.edit" },
)
