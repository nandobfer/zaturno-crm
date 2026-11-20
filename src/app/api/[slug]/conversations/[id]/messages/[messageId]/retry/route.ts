import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { retryMessage } from "@/features/conversations/services/send-service"

/** POST .../messages/{messageId}/retry — reenvia com novo idempotencyKey, sem duplicar. */
export const POST = withCompanyRoute<{ id: string; messageId: string }>(
    async ({ ctx, params }) => ok(await retryMessage(ctx, params.id, params.messageId)),
    { anyPermission: ["conversations.reply", "conversations.send_template"] },
)
