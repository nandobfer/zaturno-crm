import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { recipientsQuerySchema } from "@/features/campaigns/schemas"
import { listCampaignRecipients } from "@/features/campaigns/services/campaign-dispatch-read-service"

/** GET /api/{slug}/campaigns/{id}/recipients?cursor=&estados= — destinatários do disparo. */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = recipientsQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
        if (!parsed.success) return Response.json({ success: false, error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos" }, { status: 400 })
        return ok(await listCampaignRecipients(ctx, params.id, parsed.data))
    },
    { permission: "campaigns.view" },
)
