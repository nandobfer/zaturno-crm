import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importOffers } from "@/features/offers/services/offer-import-service"

/** POST /api/{slug}/offers/import — revalida, grava só as válidas e registra a carga. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await importOffers(ctx, body.data.rows, body.data.arquivoNome))
    },
    { permission: "offers.import" },
)
