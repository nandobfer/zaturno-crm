import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { reportDownloadUrl } from "@/features/reports/services/report-pdf-service"

/** GET /api/{slug}/reports/{id}/pdf?download=1 — URL assinada do relatório de quem gerou (outra pessoa: 404). */
export const GET = withCompanyRoute<{ id: string }>(async ({ req, ctx, params }) => ok({ url: await reportDownloadUrl(ctx, params.id, req.nextUrl.searchParams.get("download") === "1") }))
