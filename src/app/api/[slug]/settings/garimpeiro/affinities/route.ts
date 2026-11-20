import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { affinityInputSchema } from "@/features/garimpeiro/schemas"
import { createAffinity, listAffinities } from "@/features/garimpeiro/services/affinity-service"

/** GET /api/{slug}/settings/garimpeiro/affinities — produtos afins. POST — cadastro à mão (nasce ativo). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listAffinities(ctx)), { permission: "garimpeiro.configure" })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, affinityInputSchema)
        if (!body.ok) return body.response
        return created(await createAffinity(ctx, body.data))
    },
    { permission: "garimpeiro.configure" },
)
