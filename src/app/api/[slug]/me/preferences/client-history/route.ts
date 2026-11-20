import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { clientHistoryPreferenceSchema } from "@/features/sales-settings/schemas"
import { getClientHistoryPreference, setClientHistoryPreference } from "@/features/sales-settings/services/sales-settings-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const VIEW = { anyPermission: ["proposals.view", "quotes.view"] } as const

/** GET /api/{slug}/me/preferences/client-history — padrão da empresa, preferência própria e a efetiva. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getClientHistoryPreference(ctx)), VIEW)

/** PUT /api/{slug}/me/preferences/client-history — grava a preferência própria nesta empresa. */
export const PUT = withCompanyRoute(async ({ req, ctx }) => {
    const body = await parseBody(req, clientHistoryPreferenceSchema)
    if (!body.ok) return body.response
    return ok(await setClientHistoryPreference(ctx, body.data))
}, VIEW)

/** DELETE /api/{slug}/me/preferences/client-history — apaga a preferência: volta a seguir a empresa. */
export const DELETE = withCompanyRoute(async ({ ctx }) => ok(await setClientHistoryPreference(ctx, null)), VIEW)
