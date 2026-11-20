import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { priceImportBodySchema } from "@/features/products/schemas"
import { validatePriceImport } from "@/features/products/services/price-import-service"

export const runtime = "nodejs"

/** POST /api/{slug}/products/price-imports/validate — prévia por aba (UF) e por linha, com os alertas de oferta. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, priceImportBodySchema)
        if (!body.ok) return body.response
        return ok(await validatePriceImport(ctx, body.data))
    },
    { permission: "products.prices.import" },
)
