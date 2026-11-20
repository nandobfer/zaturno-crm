import { ok, validationError } from "@/lib/api/responses"
import { queryToObject } from "@/lib/api/query"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { bolsaoCountQuerySchema } from "@/features/conversations/schemas"
import { countBolsao } from "@/features/conversations/services/conversation-query"

/** GET /api/{slug}/conversations/bolsao — total de conversas do Bolsão no escopo, nas filiais e cidades filtradas, e as cidades. */
export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        const parsed = bolsaoCountQuerySchema.safeParse(queryToObject(req.nextUrl.searchParams, ["filial", "cidade"]))
        if (!parsed.success) return validationError(parsed.error)
        return ok(await countBolsao(ctx, parsed.data))
    },
    { permission: "conversations.bolsao" },
)
