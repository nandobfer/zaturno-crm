import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { pageConnectSchema } from "@/features/marketing/meta-lead-ads/schemas"
import { connectPage } from "@/features/marketing/meta-lead-ads/services/connection-service"

/** POST — conecta ou reconecta uma página da autorização. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, pageConnectSchema)
        if (!body.ok) return body.response
        return ok(await connectPage(ctx, body.data))
    },
    { permission: "marketing.configure" },
)
