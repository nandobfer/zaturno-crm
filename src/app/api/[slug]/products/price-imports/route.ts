import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { priceImportBodySchema } from "@/features/products/schemas"
import { importPrices, listPriceImports } from "@/features/products/services/price-import-service"

export const runtime = "nodejs"

/** GET /api/{slug}/products/price-imports — histórico das importações da tabela de preços (mais recentes primeiro). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listPriceImports(ctx)), { permission: "products.prices.import" })

/** POST /api/{slug}/products/price-imports — revalida e grava os preços novos/alterados das UFs marcadas. */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, priceImportBodySchema)
        if (!body.ok) return body.response
        return ok(await importPrices(ctx, body.data))
    },
    { permission: "products.prices.import" },
)
