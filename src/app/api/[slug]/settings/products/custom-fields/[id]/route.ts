import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { PRODUCT_FIELD_ENTITIES } from "@/features/custom-fields/constants"
import { customFieldUpdateSchema } from "@/features/custom-fields/schemas"
import { updateCustomField } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/products/custom-fields/{id} — edita, arquiva ou restaura o campo do produto. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, customFieldUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateCustomField(ctx, params.id, body.data, PRODUCT_FIELD_ENTITIES))
    },
    { permission: "settings.products.manage" },
)
