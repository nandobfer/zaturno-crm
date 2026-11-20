import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { assignableSellersSchema } from "@/features/conversations/schemas"
import { listAssignableSellers } from "@/features/conversations/services/conversation-transfer"

/**
 * POST /api/{slug}/conversations/assignable-sellers — quem pode receber TODAS as conversas
 * informadas (GO-DEV-710). POST porque a seleção não tem limite e não cabe na URL.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, assignableSellersSchema)
        if (!body.ok) return body.response
        return ok(await listAssignableSellers(ctx, body.data.conversationIds))
    },
    { permission: "conversations.assign" },
)
