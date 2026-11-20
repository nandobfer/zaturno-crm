import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { affinityPatchSchema } from "@/features/garimpeiro/schemas"
import { deleteAffinity, setAffinityActive } from "@/features/garimpeiro/services/affinity-service"

/** PATCH /api/{slug}/settings/garimpeiro/affinities/{id} — ativa ou inativa. DELETE — exclui. */
export const PATCH = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, affinityPatchSchema)
        if (!body.ok) return body.response
        return ok(await setAffinityActive(ctx, params.id, body.data.ativo))
    },
    { permission: "garimpeiro.configure" },
)

export const DELETE = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => ok(await deleteAffinity(ctx, params.id)), { permission: "garimpeiro.configure" })
