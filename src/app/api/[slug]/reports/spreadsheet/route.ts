import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { reportSpreadsheetRequestSchema } from "@/features/reports/schemas"
import { generateReportSpreadsheet } from "@/features/reports/services/report-spreadsheet-service"
import { reportOriginOf } from "@/features/reports/services/report-file-service"

export const runtime = "nodejs"

/**
 * POST /api/{slug}/reports/spreadsheet — gera o relatório em planilha XLSX (padrão) ou CSV (ZC-89), pelo Agente
 * Assistente, MCP ou interface; guarda na pasta da empresa e devolve as abas, os avisos e o arquivo com uma URL
 * curta. A permissão é a da área do tipo pedido (403 sem ela); o `personalizado` só exige o acesso à empresa.
 */
export const POST = withCompanyRoute(async ({ req, ctx }) => {
    const parsed = await parseBody(req, reportSpreadsheetRequestSchema)
    if (!parsed.ok) return parsed.response
    return ok(await generateReportSpreadsheet(ctx, parsed.data, { origem: reportOriginOf() }))
})
