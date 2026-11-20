import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validatePurchaseImport } from "@/features/purchase-history/services/purchase-import-service"

export const runtime = "nodejs"

/** POST /api/{slug}/purchase-history/import/validate — prévia por linha (nova, atualização ou erro com o motivo). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validatePurchaseImport(ctx, body.data.rows))
    },
    { permission: "purchase_history.import" },
)
