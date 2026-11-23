import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { syncPlanProducts } from "@/features/billing/services/product-sync"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** POST /api/integrations/planos/products/sync — "Sincronizar produtos": cria as versões pendentes e arquiva as antigas. */
export const POST = withAuthRoute(async ({ auth }) => ok(await syncPlanProducts(auth)), { permission: "integrations.planos.edit" })
