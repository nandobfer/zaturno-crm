import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { getPlanProductsStatus } from "@/features/billing/services/payments-admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/planos/products — produtos dos planos no gateway (versão, estado e preço × preço do plano). */
export const GET = withAuthRoute(async () => ok(await getPlanProductsStatus()), { permission: "integrations.planos.view" })
