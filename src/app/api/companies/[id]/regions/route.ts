import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { regionInputSchema } from "@/features/companies/schemas"
import { createRegion, listRegions } from "@/features/companies/services/region-service"

export const GET = withAuthRoute<{ id: string }>(async ({ params }) => ok(await listRegions(params.id)), {
    anyPermission: ["companies.view", "users.view"],
})

export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, regionInputSchema)
        if (!body.ok) return body.response
        return created(await createRegion(params.id, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "branches.edit" },
)
