import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importStock } from "@/features/stock/services/stock-import-service"

/** POST /api/{slug}/stock/import — revalida e grava só as linhas válidas (por produto e filial). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await importStock(ctx, body.data.rows, body.data.arquivoNome))
    },
    { permission: "stock.import" },
)
