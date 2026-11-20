import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { roundRobinPreview } from "@/features/funnel/services/lead-service"

/** POST /api/{slug}/leads/round-robin/preview — quantos leads sem responsável serão atribuídos. */
export const POST = withCompanyRoute(async ({ ctx }) => ok(await roundRobinPreview(ctx)), { permission: "funnel.round_robin" })
