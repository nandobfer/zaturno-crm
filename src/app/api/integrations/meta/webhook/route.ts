import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getMetaWebhookStatus } from "@/features/whatsapp/meta/webhook-status"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/meta/webhook — endereço do webhook para cadastrar na Meta e a situação do último evento. */
export const GET = withAuthRoute(
    async ({ req }) => {
        const forwardedHost = req.headers.get("x-forwarded-host")
        const origin = forwardedHost ? `${req.headers.get("x-forwarded-proto") ?? "https"}://${forwardedHost}` : req.nextUrl.origin
        return ok(await getMetaWebhookStatus(origin))
    },
    { permission: "integrations.meta.view" },
)
