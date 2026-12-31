import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { marketingSettingsPatchSchema } from "@/features/marketing/schemas"
import { getMarketingSettings, updateMarketingSettings } from "@/features/marketing/services/settings-service"

/** GET /api/{slug}/marketing/settings — Marketing da empresa (ZC-93); `marketing.view` ou `marketing.configure`. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getMarketingSettings(ctx)))

/** PATCH — ativação, finalidades e textos (auditado; exige todas as filiais). */
export const PATCH = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, marketingSettingsPatchSchema)
        if (!body.ok) return body.response
        return ok(await updateMarketingSettings(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
