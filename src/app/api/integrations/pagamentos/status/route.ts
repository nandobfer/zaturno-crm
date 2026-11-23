import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getPaymentsStatus } from "@/features/billing/services/payments-admin"
import { publicBaseOf } from "@/features/billing/server/request-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/pagamentos/status — modo, chave, webhook e recusas (nunca o segredo nem a chave). */
export const GET = withAuthRoute(async ({ req }) => ok(await getPaymentsStatus(publicBaseOf(req))), { permission: "integrations.pagamentos.view" })
