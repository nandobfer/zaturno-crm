import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listBillingEvents } from "@/features/billing/services/payments-admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/pagamentos/events — últimos eventos recebidos do gateway (sem o corpo). */
export const GET = withAuthRoute(async () => ok(await listBillingEvents(50)), { permission: "integrations.pagamentos.view" })
