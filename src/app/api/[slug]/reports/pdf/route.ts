import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { reportPdfRequestSchema } from "@/features/reports/schemas"
import { generateReportPdf } from "@/features/reports/services/report-pdf-service"
import { reportOriginOf } from "@/features/reports/services/report-file-service"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/reports/pdf — gera o relatório em PDF (Agente Assistente, MCP ou interface), guarda na pasta da
 * empresa e devolve o arquivo com uma URL curta. A permissão é a da área do tipo pedido (403 sem ela).
 */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const parsed = await parseBody(req, reportPdfRequestSchema)
    if (!parsed.ok) return parsed.response
    return ok(await generateReportPdf(ctx, parsed.data, { origem: reportOriginOf() }))
})
