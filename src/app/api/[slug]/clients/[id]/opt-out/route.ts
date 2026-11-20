import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { manualOptOut } from "@/features/conversations/services/conversation-service"

/** POST /api/{slug}/clients/{id}/opt-out — opt-out manual (auditado; move o lead para Opt-out). */
export const POST = withCompanyRoute<{ id: string }>(
    async ({ ctx, params }) => {
        await manualOptOut(ctx, params.id)
        return ok({ optOut: true })
    },
    { permission: "conversations.opt_out" },
)
