import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { transferPreviewSchema } from "@/features/portfolios/schemas"
import { previewTransfer } from "@/features/portfolios/services/portfolio-transfer-service"

/** POST /api/{slug}/portfolios/transfer/preview — textos da confirmação da transferência (issue #88). */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, transferPreviewSchema)
        if (!body.ok) return body.response
        return ok(await previewTransfer(ctx, body.data))
    },
    { permission: "portfolios.transfer" },
)
