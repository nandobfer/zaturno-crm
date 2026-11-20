import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { paymentConditionUpdateSchema } from "@/features/products/payment-condition-schemas"
import { updatePaymentCondition } from "@/features/products/services/payment-condition-service"

export const runtime = "nodejs"

/** PATCH /api/{slug}/settings/payment-conditions/{id} — renomeia, arquiva (`arquivado: true`) ou restaura. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, paymentConditionUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updatePaymentCondition(ctx, params.id, body.data))
    },
    { permission: "settings.products.manage" },
)
