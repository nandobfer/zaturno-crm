import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { conversationIdsQuerySchema } from "@/features/conversations/schemas"
import { listConversationIds } from "@/features/conversations/services/conversation-query"

/** GET /api/{slug}/conversations/ids — ids de todas as conversas do filtro ("Selecionar todas"). */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = conversationIdsQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "responsavel", "cidade", "numero"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok({ ids: await listConversationIds(ctx, parsed.data) })
    },
    { permission: "conversations.assign" },
)
