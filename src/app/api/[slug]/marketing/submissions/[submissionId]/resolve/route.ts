import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { pendingResolveSchema } from "@/features/marketing/sites/schemas"
import { resolvePending } from "@/features/marketing/sites/services/pending-service"

/** POST /api/{slug}/marketing/submissions/{submissionId}/resolve — escolhe o contato, corrige o celular ou descarta (ZC-94). */
export const POST = withCompanyRoute<{ submissionId: string }>(
    async ({ req, ctx, params }) => {
        const body = await parseBody(req, pendingResolveSchema)
        if (!body.ok) return body.response
        return ok(await resolvePending(ctx, params.submissionId, body.data))
    },
    { permission: "marketing.configure" },
)
