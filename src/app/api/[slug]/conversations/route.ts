import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { conversationListQuerySchema } from "@/features/conversations/schemas"
import { listConversations } from "@/features/conversations/services/conversation-query"

/** GET /api/{slug}/conversations — lista no escopo com busca e filtros. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = conversationListQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "responsavel", "cidade", "numero"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await listConversations(ctx, parsed.data))
    },
    { permission: "conversations.view" },
)
