import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { timelineQuerySchema } from "@/features/conversations/schemas"
import { getTimeline } from "@/features/conversations/services/conversation-query"

/** GET /api/{slug}/conversations/{id}/timeline?antes — mensagens e eventos intercalados. */
export const GET = withCompanyRoute<{ id: string }>(
    async ({ req, ctx, params }) => {
        const parsed = timelineQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await getTimeline(ctx, params.id, parsed.data.antes, parsed.data.limit))
    },
    { permission: "conversations.view" },
)
