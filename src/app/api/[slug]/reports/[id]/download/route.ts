import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { reportDownloadUrl } from "@/features/reports/services/report-file-service"

/**
 * GET /api/{slug}/reports/{id}/download?download=1 — URL assinada do relatório (PDF, XLSX ou CSV) de quem gerou:
 * outra pessoa ou outra empresa → 404; sem a permissão da área do tipo hoje → 403.
 */
export const GET = withCompanyRoute<{ id: string }>(async ({ req, ctx, params }) => ok({ url: await reportDownloadUrl(ctx, params.id, req.nextUrl.searchParams.get("download") === "1") }))
