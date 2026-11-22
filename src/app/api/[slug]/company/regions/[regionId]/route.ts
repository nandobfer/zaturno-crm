import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { regionUpdateSchema } from "@/features/companies/schemas"
import { updateRegion } from "@/features/companies/services/region-service"

/** Regional de OUTRA empresa → 404 (a busca é por `{ _id, companyId }`). */
export const PATCH = withCompanyRoute<{ regionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, regionUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateRegion(String(ctx.companyId), params.regionId, body.data, { userId: ctx.auth.userId, authId: ctx.auth.authId }))
    },
    { permission: "company.branches.edit" },
)
