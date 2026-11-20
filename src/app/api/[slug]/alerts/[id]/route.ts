import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getAlert } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/alerts/{id} — detalhe com o histórico (fora do que a pessoa vê → 404). */
export const GET = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await getAlert(ctx, params.id)), { permission: "alerts.view" })
