import { withCompanyRoute } from "@/lib/auth/company-route"
import { ok } from "@/lib/api/responses"
import { restoreClientContactMemoryByUser } from "@/features/sales-agent/services/contact-memory-service"

/** POST /api/{slug}/clients/{id}/contact-memories/{memoryId}/restore — restaura a memória do agente arquivada na ficha. */
export const POST = withCompanyRoute<{ id: string; memoryId: string }>(
    async ({ ctx, params }) => {
        await restoreClientContactMemoryByUser(ctx, params.id, params.memoryId)
        return ok({ id: params.memoryId })
    },
    { permission: "conversations.contact_memories" },
)
