import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { customFieldReorderSchema } from "@/features/custom-fields/schemas"
import { reorderCustomFields } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/products/custom-fields/reorder — nova ordem dos campos ativos do produto (`{ ids }`). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, customFieldReorderSchema)
        if (!body.ok) return body.response
        return ok(await reorderCustomFields(ctx, "produtos", body.data.ids))
    },
    { permission: "settings.products.manage" },
)
