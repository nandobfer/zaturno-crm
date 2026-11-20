import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateStockImport } from "@/features/stock/services/stock-import-service"

/** POST /api/{slug}/stock/import/validate — prévia por linha (nova, atualização ou erro com o motivo). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateStockImport(ctx, body.data.rows))
    },
    { permission: "stock.import" },
)
