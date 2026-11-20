import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { validateOfferImport } from "@/features/offers/services/offer-import-service"

/** POST /api/{slug}/offers/import/validate — prévia por linha (nova, atualização ou erro). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await validateOfferImport(ctx, body.data.rows))
    },
    { permission: "offers.import" },
)
