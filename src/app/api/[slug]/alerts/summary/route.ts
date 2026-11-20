import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { alertSummary } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/alerts/summary — sino e menu: abertos da pessoa (e da equipe) e até 8 por aba. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await alertSummary(ctx)), { permission: "alerts.view" })
