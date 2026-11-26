import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { criteriaOrderSchema } from "@/features/garimpeiro/schemas"
import { reorderCriteria } from "@/features/garimpeiro/services/settings-service"

/** PUT /api/{slug}/settings/garimpeiro/criteria/order — nova ordem (lista completa dos ids). */
export const PUT = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, criteriaOrderSchema)
        if (!body.ok) return body.response
        return ok(await reorderCriteria(ctx, body.data.ids))
    },
    { permission: "garimpeiro.configure" },
)
