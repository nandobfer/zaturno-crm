import { format } from "date-fns"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { leadExportSchema } from "@/features/funnel/schemas"
import { exportFunnelLeads } from "@/features/funnel/services/lead-export-service"

export const maxDuration = 120

/** POST /api/{slug}/leads/export — planilha da visão Lista (selecionados ou todos do filtro, colunas visíveis). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, leadExportSchema)
        if (!body.ok) return body.response
        const { bytes } = await exportFunnelLeads(ctx, body.data)
        return spreadsheetResponse(bytes, `funil-${format(new Date(), "yyyy-MM-dd-HHmm")}.xlsx`)
    },
    { permission: "funnel.export" },
)
