import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { resolveAlert } from "@/features/alerts/services/alert-service"

export const runtime = "nodejs"

/** POST /api/{slug}/alerts/{id}/resolve — marca o alerta aberto como resolvido (já fechado → 409). */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await resolveAlert(ctx, params.id)), { permission: "alerts.resolve" })
