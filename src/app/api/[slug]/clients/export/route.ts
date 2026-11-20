import { format } from "date-fns"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { spreadsheetResponse } from "@/features/spreadsheet-import/server"
import { clientExportSchema } from "@/features/clients/schemas"
import { exportClients } from "@/features/clients/services/client-export-service"

export const runtime = "nodejs"
export const maxDuration = 120

/** POST /api/{slug}/clients/export — planilha completa ou lista para campanha (selecionados ou todos do filtro). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, clientExportSchema)
        if (!body.ok) return body.response
        const { bytes } = await exportClients(ctx, body.data)
        const prefix = body.data.formato === "campanha" ? "lista-campanha" : "clientes"
        return spreadsheetResponse(bytes, `${prefix}-${format(new Date(), "yyyy-MM-dd-HHmm")}.xlsx`)
    },
    { permission: "clients.export" },
)
