import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { registerPaymentsWebhook } from "@/features/billing/services/webhook-register"
import { publicBaseOf } from "@/features/billing/server/request-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/integrations/pagamentos/webhook-register — registra (ou registra de novo) o webhook com segredo gerado. */
export const POST = withAuthRoute(async ({ req, auth }) => ok(await registerPaymentsWebhook(auth, publicBaseOf(req))), { permission: "integrations.pagamentos.edit" })
