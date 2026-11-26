import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { getRunDetail } from "@/features/garimpeiro/services/run-service"

/** GET /api/{slug}/settings/garimpeiro/runs/{runId} — detalhe com candidatas, pontuação e passos (outra empresa → 404). */
export const GET = withCompanyRoute<{ runId: string }>(async ({ ctx, params }) => ok(await getRunDetail(params.runId, ctx.companyId)), { permission: "garimpeiro.view" })
