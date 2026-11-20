import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { paymentConditionReorderSchema } from "@/features/products/payment-condition-schemas"
import { reorderPaymentConditions } from "@/features/products/services/payment-condition-service"

export const runtime = "nodejs"

/** PUT /api/{slug}/settings/payment-conditions/reorder — nova ordem das condições ativas (sem a base). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, paymentConditionReorderSchema)
        if (!body.ok) return body.response
        return ok(await reorderPaymentConditions(ctx, body.data.ids))
    },
    { permission: "settings.products.manage" },
)
