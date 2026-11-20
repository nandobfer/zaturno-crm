import { ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { regionUpdateSchema } from "@/features/companies/schemas"
import { updateRegion } from "@/features/companies/services/region-service"

export const PATCH = withAuthRoute<{ id: string; regionId: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, regionUpdateSchema)
        if (!body.ok) return body.response
        return ok(await updateRegion(params.id, params.regionId, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "branches.edit" },
)
