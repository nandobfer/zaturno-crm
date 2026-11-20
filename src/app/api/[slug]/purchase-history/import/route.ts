import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importPurchases } from "@/features/purchase-history/services/purchase-import-service"

export const runtime = "nodejs"

/** POST /api/{slug}/purchase-history/import — revalida e grava só as linhas válidas (substitui o mês de cada filial da planilha). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await importPurchases(ctx, body.data.rows, body.data.arquivoNome))
    },
    { permission: "purchase_history.import" },
)
