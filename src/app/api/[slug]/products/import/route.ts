import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { importRowsBodySchema } from "@/features/spreadsheet-import/types"
import { importProducts } from "@/features/products/services/product-import-service"

/** POST /api/{slug}/products/import — revalida e grava só as linhas válidas (upsert pelo SKU). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, importRowsBodySchema)
        if (!body.ok) return body.response
        return ok(await importProducts(ctx, body.data.rows, body.data.arquivoNome))
    },
    { permission: "products.import" },
)
