import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { currentAuditOrigin } from "@/lib/auth/token-principal-store"
import { reportPdfRequestSchema } from "@/features/reports/schemas"
import { generateReportPdf } from "@/features/reports/services/report-pdf-service"
import type { ReportOrigin } from "@/features/reports/constants"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/reports/pdf — gera o relatório em PDF (Agente Assistente, MCP ou interface), guarda na pasta da
 * empresa e devolve o arquivo com uma URL curta. A permissão é a da área do tipo pedido (403 sem ela).
 */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const parsed = await parseBody(req, reportPdfRequestSchema)
    if (!parsed.ok) return parsed.response
    // Origem do registro: MCP com token, assistente com o marcador do turno, ou a própria interface.
    const origin = currentAuditOrigin()
    const origem: ReportOrigin = origin?.canal === "mcp" ? "mcp" : origin?.canal === "assistente" ? "assistente" : "interface"
    return ok(await generateReportPdf(ctx, parsed.data, { origem }))
})
