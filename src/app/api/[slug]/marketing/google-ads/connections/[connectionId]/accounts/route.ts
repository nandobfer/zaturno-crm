import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { accountsSelectSchema } from "@/features/marketing/google-ads/schemas"
import { refreshConnection, selectAccounts } from "@/features/marketing/google-ads/services/connection-service"
import { getGoogleAds } from "@/features/marketing/google-ads/services/overview"

/** POST — lê de novo no Google as contas e as ações de conversão. */
export const POST = withCompanyRoute<{ connectionId: string }>(
    async ({ ctx, params }) => {
        await refreshConnection(ctx, params.connectionId)
        return ok(await getGoogleAds(ctx))
    },
    { permission: "marketing.configure" },
)

/** PUT — escolhe as contas usadas e lê as ações delas. */
export const PUT = withCompanyRoute<{ connectionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, accountsSelectSchema)
        if (!body.ok) return body.response
        await selectAccounts(ctx, params.connectionId, body.data)
        return ok(await getGoogleAds(ctx))
    },
    { permission: "marketing.configure" },
)
