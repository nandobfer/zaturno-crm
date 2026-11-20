import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { bulkPreviewSchema } from "@/features/funnel/schemas"
import { previewBulkSelection } from "@/features/funnel/services/lead-bulk-service"

/** POST /api/{slug}/leads/bulk/preview — quantos leads a seleção tem e quantos têm cotação aberta (confirmação). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, bulkPreviewSchema)
        if (!body.ok) return body.response
        return ok(await previewBulkSelection(ctx, body.data.selecao))
    },
    { anyPermission: ["funnel.assign_bulk", "funnel.move_bulk", "funnel.mark_lost_bulk"] },
)
