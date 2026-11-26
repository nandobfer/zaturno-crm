import { created, ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { affinityInputSchema } from "@/features/classificador/schemas"
import { createAffinity, listAffinities } from "@/features/classificador/services/affinity-service"

/** GET /api/{slug}/settings/classificador/affinities — produtos afins. POST — cadastro à mão (nasce ativo). */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await listAffinities(ctx)), { permission: "classificador.configure" })

export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, affinityInputSchema)
        if (!body.ok) return body.response
        return created(await createAffinity(ctx, body.data))
    },
    { permission: "classificador.configure" },
)
