import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { retryInstanceWebhook } from "@/features/whatsapp/evolution/server/instances"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/{slug}/settings/whatsapp/web/instances/{instanceId}/webhook — nova tentativa de registrar o recebimento. */
export const POST = withCompanyRoute<{ instanceId: string }>(async ({ req, ctx, params }) => ok(await retryInstanceWebhook(ctx, params.instanceId, new URL(req.url).origin)), {
    permission: "settings.whatsapp.edit",
})
