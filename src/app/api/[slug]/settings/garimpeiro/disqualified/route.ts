import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { listDisqualified } from "@/features/garimpeiro/services/disqualify-service"

/** GET /api/{slug}/settings/garimpeiro/disqualified — leads garimpados desqualificados, do mais recente (ZC-50). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listDisqualified(ctx)), { permission: "garimpeiro.view" })
