import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { restoreContactMemoryByUser } from "@/features/sales-agent/services/contact-memory-service"

/** POST /api/{slug}/conversations/{id}/contact-memories/{memoryId}/restore — restaura a memória arquivada do contato. */
export const POST = withCompanyRoute<{ id: string; memoryId: string }>(
    async ({ ctx, params }) => {
        await restoreContactMemoryByUser(ctx, params.id, params.memoryId)
        return ok({ id: params.memoryId })
    },
    { permission: "conversations.contact_memories" },
)
