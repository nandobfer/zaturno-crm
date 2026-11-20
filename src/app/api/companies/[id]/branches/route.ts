import { created, ok } from "@/lib/api/responses"
import { parseBody } from "@/lib/auth/company-route"
import { withAuthRoute } from "@/lib/auth/route"
import { branchInputSchema } from "@/features/companies/schemas"
import { createBranch, listBranches } from "@/features/companies/services/branch-service"

export const GET = withAuthRoute<{ id: string }>(async ({ params }) => ok(await listBranches(params.id)), {
    anyPermission: ["companies.view", "users.view"],
})

export const POST = withAuthRoute<{ id: string }>(
    async ({ req, auth, params }) => {
        const body = await parseBody(req, branchInputSchema)
        if (!body.ok) return body.response
        return created(await createBranch(params.id, body.data, { userId: auth.userId, authId: auth.authId }))
    },
    { permission: "branches.edit" },
)
