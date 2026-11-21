import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { resolvePublicOrigin } from "@/lib/http/public-origin"
import { getMetaWebhookStatus } from "@/features/whatsapp/meta/webhook-status"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/meta/webhook — endereço do webhook para cadastrar na Meta e a situação do último evento. */
export const GET = withAuthRoute(
    async ({ req }) => ok(await getMetaWebhookStatus(resolvePublicOrigin(req.headers, req.url))),
    { permission: "integrations.meta.view" },
)
