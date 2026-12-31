import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { buildCampaignLink } from "@/features/marketing/links/builder"
import { linkSchema } from "@/features/marketing/links/schemas"

/** POST /api/{slug}/marketing/links — gera o link parametrizado, sem gravar nada (ZC-94). */
export const POST = withCompanyRoute(async ({ req }) => {
    const body = await parseBody(req, linkSchema)
    if (!body.ok) return body.response
    return ok({ url: buildCampaignLink(body.data) })
}, { anyPermission: ["marketing.view", "marketing.configure"] })
