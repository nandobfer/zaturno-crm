import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { returnToAgent } from "@/features/sales-agent/services/session-service"

/** POST /api/{slug}/conversations/{id}/agent-return — "Devolver ao agente". */
export const POST = withCompanyRoute<{ id: string }>(async ({ ctx, params }) => {
    await returnToAgent(ctx, params.id)
    return ok({ id: params.id })
}, { permission: "conversations.take" })
